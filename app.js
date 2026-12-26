const storageKey = 'escritoria.cadernos.v1';
const compactPaperFraction = 0.29;
const maxEffectsGain = 4;
const title = document.querySelector('#title');
const writing = document.querySelector('#writing');
const paperImages = document.querySelector('#paper-images');
const imageStatus = document.querySelector('#image-status');
const downloadButton = document.querySelector('#download-button');
const feed = document.querySelector('#feed');
const machine = document.querySelector('.machine');
const paper = document.querySelector('.paper');
const paperWindow = document.querySelector('.paper-window');
const paperReveal = document.querySelector('.paper-reveal');
const lamp = document.querySelector('#lamp');
const paperGrip = document.querySelector('#paper-grip');
const returnHint = document.querySelector('#return-hint');
const clearButton = document.querySelector('#clear-button');
const clearDialog = document.querySelector('#clear-dialog');
const count = document.querySelector('#count');
const saved = document.querySelector('#saved');
const drafts = document.querySelector('#drafts');
const draftList = document.querySelector('#draft-list');
const emptyDraftList = document.querySelector('#empty-draft-list');
const draftCategory = document.querySelector('#draft-category');
const draftCategories = new Map([...draftCategory.options].map(option => [option.value, option.textContent]));
const activeDraftName = document.querySelector('#active-draft-name');
const categoryStatus = document.querySelector('#category-status');
const soundMenu = document.querySelector('.sound-menu');
const soundButton = document.querySelector('#mute-button');
const volumeControl = document.querySelector('#effects-volume');
const volumeValue = document.querySelector('#volume-value');
const appearance = document.querySelector('#appearance');
const lightControl = document.querySelector('#light-level');
const lightValue = document.querySelector('#light-value');
const sizeControl = document.querySelector('#writing-size');
const sizeValue = document.querySelector('#writing-size-value');
const sceneControl = document.querySelector('#scene');
const backgroundColor = document.querySelector('#background-color');
const customBackground = document.querySelector('#custom-background');
const focusButton = document.querySelector('#focus-button');
const paperButton = document.querySelector('#paper-button');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const caretMirror = document.createElement('div');
const caretPrefix = document.createTextNode('');
const caretTail = document.createElement('span');
caretMirror.className = 'caret-mirror';
caretMirror.setAttribute('aria-hidden', 'true');
caretMirror.append(caretPrefix, caretTail);
document.body.append(caretMirror);

function blankDraft() {
  return { id: Date.now().toString(36) + Math.random().toString(36).slice(2), title: '', body: '', category: '', saved: false };
}

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (stored?.items.some(item => item.id === stored.active)) return stored;
  } catch {
    // Start with a blank sheet if browser storage is unavailable.
  }
  const draft = blankDraft();
  return { active: draft.id, sound: true, items: [draft] };
}

const state = loadState();
for (const name of Array.isArray(state.customCategories) ? state.customCategories : []) {
  const value = 'custom:' + name;
  if (typeof name !== 'string' || !name.trim() || draftCategories.has(value)) continue;
  draftCategories.set(value, name);
  draftCategory.add(new Option(name, value));
}
for (const draft of state.items) {
  if (draft.saved === undefined) draft.saved = Boolean(draft.category && draftCategories.has(draft.category));
  if (draft.saved && !draft.savedCategory) draft.savedCategory = draft.category;
}
if (!Number.isInteger(state.volume) || state.volume < 0 || state.volume > 100) state.volume = 75;
if (!Number.isInteger(state.light) || state.light < 0 || state.light > 100) state.light = 70;
if (!Number.isInteger(state.fontSize) || state.fontSize < 14 || state.fontSize > 32) state.fontSize = 20;
if (![...sceneControl.options].some(option => option.value === state.scene)) state.scene = 'classic';
if (!/^#[\da-f]{6}$/i.test(state.backgroundColor)) state.backgroundColor = '#322932';
let audio;
let effectsGain;
let keyNoise;
let composing = false;
let strikeAnimation;
let lineAnimation;
let caretLine = 0;
let paperLevel = 0;
let lightLevel = 0;
let drag;
let pendingReturn;
let importingImages = false;

function setLightPosition(level) {
  lightLevel = Math.max(0, Math.min(100, level));
  const rail = paperWindow.getBoundingClientRect();
  const left = rail.left - machine.getBoundingClientRect().left + rail.width * lightLevel / 100;
  machine.style.setProperty('--strike-x', left + 'px');
  lamp.setAttribute('aria-valuenow', Math.round(lightLevel));
}

function setPaperHeight(level) {
  paperLevel = Math.max(0, Math.min(100, level));
  const raised = paperLevel === 100;
  machine.style.setProperty('--paper-top', (compactPaperFraction * (100 - paperLevel)) + '%');
  machine.classList.toggle('paper-raised', raised);
  paperGrip.setAttribute('aria-valuenow', Math.round(paperLevel));
  paperButton.setAttribute('aria-pressed', raised);
  paperButton.querySelector('.dock-label').textContent = raised ? 'Baixar papel' : 'Subir papel';
}

function activeDraft() {
  return state.items.find(item => item.id === state.active);
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    saved.textContent = activeDraft().saved ? 'Salvo neste navegador' : 'Rascunho recuperável';
    return true;
  } catch {
    saved.textContent = 'Falha ao salvar. Baixe seu texto.';
    return false;
  }
}

function saveDraftChanges(draft = activeDraft()) {
  draft.saved = false;
  return save();
}

function sizePaper() {
  writing.style.height = 'auto';
  writing.style.height = writing.scrollHeight + 'px';
}

function showWordCount() {
  clearButton.disabled = writing.value.length === 0 && !activeDraft().images?.length;
  const words = writing.value.trim().match(/\S+/gu)?.length ?? 0;
  count.textContent = words + (words === 1 ? ' palavra' : ' palavras');
}

function showDraft() {
  clearCarriageReturn();
  const draft = activeDraft();
  title.value = draft.title;
  writing.value = draft.body;
  renderPaperImages();
  writing.setSelectionRange(0, 0);
  sizePaper();
  showWordCount();
  feed.scrollTop = 0;
  positionStrikeHead();
}

function measureCaret(value, caret) {
  caretMirror.style.width = writing.clientWidth + 'px';
  caretPrefix.data = value.slice(0, caret);
  caretTail.textContent = value.slice(caret) || '\u200b';
  const marker = caretTail.getClientRects()[0];
  if (!marker) return;
  const mirror = caretMirror.getBoundingClientRect();
  return { x: marker.left - mirror.left, y: marker.top - mirror.top };
}

function caretOffset() {
  return writing.selectionDirection === 'backward' ? writing.selectionStart : writing.selectionEnd;
}

function positionStrikeHead() {
  if (pendingReturn && document.activeElement === writing && drag?.target !== 'light' &&
    (writing.selectionStart !== pendingReturn.offset || writing.selectionEnd !== pendingReturn.offset)) {
    clearCarriageReturn();
  }
  const marker = measureCaret(writing.value, caretOffset());
  if (!marker) return caretLine;
  if (!pendingReturn && (drag?.target !== 'light' || drag.returned)) {
    const rail = paperWindow.getBoundingClientRect();
    const offset = writing.getBoundingClientRect().left + marker.x - rail.left;
    setLightPosition(100 * offset / rail.width);
  }
  caretLine = marker.y;
  return caretLine;
}

function atWritingEnd() {
  return writing.selectionStart === writing.value.length && writing.selectionEnd === writing.value.length;
}

function earlyReturnOffset() {
  const offset = caretOffset();
  const beforeCaret = writing.value.slice(0, offset);
  if (beforeCaret.slice(beforeCaret.lastIndexOf('\n') + 1).trim()) return offset;
}

function wouldWrap(text) {
  const end = writing.value.length;
  const current = measureCaret(writing.value, end);
  const next = measureCaret(writing.value + text, end + text.length);
  return current && next && next.y > current.y;
}

function returnPosition() {
  const margin = writing.getBoundingClientRect().left;
  machine.style.setProperty('--return-x', (margin - machine.getBoundingClientRect().left) + 'px');
  return margin;
}

function positionWaitingLight() {
  returnPosition();
  const rail = paperWindow.getBoundingClientRect();
  setLightPosition(100 * (writing.getBoundingClientRect().right - rail.left) / rail.width);
}

function waitForCarriage(text = '') {
  pendingReturn = { offset: writing.value.length, text };
  machine.classList.add('awaiting-return');
  returnHint.textContent = 'Arraste a luz até a margem esquerda para continuar.';
  positionWaitingLight();
  playBell();
}

function clearCarriageReturn() {
  if (!pendingReturn) return;
  pendingReturn = undefined;
  machine.classList.remove('awaiting-return');
  returnHint.textContent = '';
}

function returnCarriage(earlyOffset, pointerX = Infinity) {
  if (!pendingReturn && earlyOffset === undefined) return;
  const rail = paperWindow.getBoundingClientRect();
  const margin = returnPosition();
  const center = rail.left + rail.width * lightLevel / 100;
  // The user can grab the lamp by either edge instead of its center.
  if (center > margin + 16 && (pointerX > margin + 8 || center > margin + 30)) return;
  const { offset, text } = pendingReturn ?? { offset: earlyOffset, text: '' };
  if (drag?.target === 'light') drag.returned = true;
  clearCarriageReturn();
  writing.setRangeText('\n' + text, offset, offset, 'end');
  writing.focus({ preventScroll: true });
  writing.dispatchEvent(new InputEvent('input'));
  advancePaper();
  playCarriage();
}

function advancePaper() {
  const lineHeight = parseFloat(getComputedStyle(writing).lineHeight);
  const paperTravel = paperWindow.clientHeight * compactPaperFraction;
  setPaperHeight(paperLevel + 100 * lineHeight / paperTravel);
  animateStrike(true);
}

function animateStrike(advanceLine) {
  if (reducedMotion.matches) return;
  if (!advanceLine) {
    strikeAnimation?.cancel();
    strikeAnimation = lamp.animate(
      [{ translate: '0 2px' }, { translate: '0 0' }],
      { duration: 95, easing: 'ease-out' },
    );
    return;
  }
  lineAnimation?.cancel();
  lineAnimation = paper.animate(
    [{ transform: 'translateY(7px)' }, { transform: 'translateY(0)' }],
    { duration: 180, easing: 'cubic-bezier(.16,.75,.24,1)' },
  );
}

function loadPaper() {
  showDraft();
  if (!reducedMotion.matches) {
    paperReveal.animate(
      [{ clipPath: 'inset(100% 0 0)' }, { clipPath: 'inset(0)' }],
      { duration: 400, easing: 'ease-out' },
    );
  }
}

function audioContext() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!state.sound || state.volume === 0 || !Audio) return;
  try {
    if (!audio) {
      audio = new Audio();
      effectsGain = audio.createGain();
      effectsGain.gain.value = maxEffectsGain * state.volume / 100;
      const compressor = audio.createDynamicsCompressor();
      compressor.threshold.value = -5;
      compressor.knee.value = 4;
      compressor.ratio.value = 12;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.075;
      effectsGain.connect(compressor).connect(audio.destination);
      keyNoise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.07), audio.sampleRate);
      const samples = keyNoise.getChannelData(0);
      for (let index = 0; index < samples.length; index++) {
        samples[index] = Math.random() * 2 - 1;
      }
    }
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
    return audio;
  } catch {
    // Audio availability does not affect editing.
  }
}

function playNoise(context, { frequency, pitch, strength, duration, delay = 0 }) {
  const noise = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const volume = context.createGain();
  const start = context.currentTime + delay;
  noise.buffer = keyNoise;
  noise.playbackRate.value = pitch;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  volume.gain.setValueAtTime(strength, start);
  volume.gain.exponentialRampToValueAtTime(0.001, start + duration);
  noise.connect(filter).connect(volume).connect(effectsGain);
  noise.start(start);
}

function playKey(lineBreak) {
  const context = audioContext();
  if (!context) return;
  playNoise(context, lineBreak
    ? { frequency: 800, pitch: 0.65, strength: 0.28, duration: 0.09 }
    : { frequency: 2200, pitch: 0.85 + Math.random() * 0.45, strength: 0.28, duration: 0.035 });
}

function playBell() {
  const context = audioContext();
  if (!context) return;
  const start = context.currentTime;
  for (const [frequency, strength, decay] of [[1480, 0.075, 0.42], [2212, 0.045, 0.23], [3527, 0.025, 0.13]]) {
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(strength, start);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    tone.connect(volume).connect(effectsGain);
    tone.start(start);
    tone.stop(start + decay);
  }
}

function playCarriage() {
  const context = audioContext();
  if (!context) return;
  playNoise(context, { frequency: 680, pitch: 0.46, strength: 0.32, duration: 0.1 });
  playNoise(context, { frequency: 1420, pitch: 0.7, strength: 0.35, duration: 0.07, delay: 0.07 });
}

function followTyping() {
  if (writing.selectionEnd !== writing.value.length) return;
  const distance = writing.getBoundingClientRect().bottom - feed.getBoundingClientRect().bottom;
  if (distance > -52) feed.scrollTop += distance + 52;
}

title.addEventListener('input', () => {
  activeDraft().title = title.value;
  saveDraftChanges();
});

writing.addEventListener('beforeinput', event => {
  if (!event.cancelable || !atWritingEnd()) return;
  if (pendingReturn && ['insertText', 'insertLineBreak', 'insertParagraph'].includes(event.inputType)) {
    event.preventDefault();
    return;
  }
  if (event.inputType === 'insertText' && event.data && !/[\r\n]/.test(event.data) && wouldWrap(event.data)) {
    event.preventDefault();
    waitForCarriage(event.data);
  }
});

writing.addEventListener('input', event => {
  clearCarriageReturn();
  activeDraft().body = writing.value;
  sizePaper();
  showWordCount();
  followTyping();
  const previousLine = caretLine;
  const nextLine = positionStrikeHead();
  const lineBreak = event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph';
  if (!composing && (lineBreak || ['insertText', 'deleteContentBackward'].includes(event.inputType))) {
    const advanceLine = lineBreak || nextLine > previousLine;
    if (advanceLine) advancePaper();
    else animateStrike(false);
    playKey(advanceLine);
  }
  if (event.inputType === 'insertText' && !composing && atWritingEnd() && wouldWrap('M')) waitForCarriage();
  saveDraftChanges();
});
writing.addEventListener('selectionchange', positionStrikeHead);
writing.addEventListener('click', positionStrikeHead);
writing.addEventListener('keyup', positionStrikeHead);
writing.addEventListener('compositionstart', () => { composing = true; });
writing.addEventListener('compositionend', () => {
  composing = false;
  positionStrikeHead();
});
window.addEventListener('resize', () => {
  sizePaper();
  if (pendingReturn) {
    if (drag?.target === 'light') returnPosition();
    else positionWaitingLight();
  } else positionStrikeHead();
  if (document.activeElement === writing) followTyping();
});

soundButton.addEventListener('click', () => {
  state.sound = !state.sound;
  updateVolume();
  playKey(false);
  save();
});

function updateVolume() {
  soundButton.setAttribute('aria-pressed', state.sound);
  soundMenu.toggleAttribute('data-muted', !state.sound || state.volume === 0);
  volumeValue.textContent = state.volume + '%';
  if (effectsGain) {
    effectsGain.gain.value = maxEffectsGain * state.volume / 100;
  }
}

document.addEventListener('click', event => {
  if (soundMenu.open && !soundMenu.contains(event.target)) soundMenu.open = false;
});

volumeControl.addEventListener('input', () => {
  state.volume = volumeControl.valueAsNumber;
  updateVolume();
  save();
});

function updateAppearance() {
  lightValue.textContent = state.light + '%';
  machine.style.setProperty('--light-opacity', Math.min(1, state.light / 70));
  machine.style.setProperty('--light-brightness', 1 + Math.max(0, state.light - 70) / 50);
  document.body.dataset.scene = state.scene;
  document.body.style.setProperty('--custom-scene', state.backgroundColor);
  customBackground.hidden = state.scene !== 'custom';
}

function updateWritingSize() {
  const size = state.fontSize + 'px';
  document.body.style.setProperty('--writing-size', size);
  sizeValue.textContent = state.fontSize + ' px';
}

document.querySelector('#appearance-button').addEventListener('click', () => appearance.showModal());
sizeControl.addEventListener('input', () => {
  state.fontSize = sizeControl.valueAsNumber;
  updateWritingSize();
  sizePaper();
  if (pendingReturn) positionWaitingLight();
  else positionStrikeHead();
  followTyping();
  save();
});
for (const [control, setting, eventName] of [
  [lightControl, 'light', 'input'],
  [sceneControl, 'scene', 'change'],
  [backgroundColor, 'backgroundColor', 'input'],
]) {
  control.addEventListener(eventName, () => {
    state[setting] = control === lightControl ? control.valueAsNumber : control.value;
    updateAppearance();
    save();
  });
}

paperButton.addEventListener('click', () => setPaperHeight(paperLevel === 100 ? 0 : 100));

function startDrag(event, target) {
  if (drag || !event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  const isLight = target === 'light';
  if (!isLight) paperGrip.focus({ preventScroll: true });
  const bounds = paperWindow.getBoundingClientRect();
  const renderedTop = paperReveal.getBoundingClientRect().top - bounds.top;
  const paperTravel = bounds.height * compactPaperFraction;
  const lampCenter = lamp.getBoundingClientRect().left + lamp.offsetWidth / 2;
  drag = {
    target,
    id: event.pointerId,
    start: isLight ? event.clientX : event.clientY,
    level: isLight ? (lampCenter - bounds.left) * 100 / bounds.width : (1 - renderedTop / paperTravel) * 100,
    travel: isLight ? bounds.width : -paperTravel,
    earlyReturn: isLight && earlyReturnOffset() !== undefined,
    lastTick: event.clientX,
  };
  if (drag.earlyReturn) {
    returnPosition();
    machine.classList.add('return-gesture');
  }
  machine.setPointerCapture(event.pointerId);
  machine.classList.add('dragging-' + target);
}

lamp.addEventListener('pointerdown', event => startDrag(event, 'light'));
paperGrip.addEventListener('pointerdown', event => startDrag(event, 'paper'));
paper.addEventListener('pointerdown', event => {
  if (event.target === paper && event.pointerType === 'mouse') startDrag(event, 'paper');
});
function dragLight(pointerX) {
  if (drag.returned) return;
  const delta = pointerX - drag.start;
  setLightPosition(drag.level + delta * 100 / drag.travel);
  if ((pendingReturn || drag.earlyReturn) && drag.lastTick - pointerX >= 13) {
    drag.lastTick = pointerX;
    const context = audioContext();
    if (context) playNoise(context, { frequency: 1050, pitch: 0.9, strength: 0.14, duration: 0.035 });
  }
  if (delta <= -4) returnCarriage(drag.earlyReturn ? earlyReturnOffset() : undefined, pointerX);
}

window.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  if (event.pointerType === 'mouse' && event.buttons === 0) {
    stopDrag();
    return;
  }
  if (drag.target === 'light') dragLight(event.clientX);
  else setPaperHeight(drag.level + (event.clientY - drag.start) * 100 / drag.travel);
});

function stopDrag() {
  const { target } = drag;
  machine.classList.remove('dragging-' + target, 'return-gesture');
  drag = undefined;
  if (target !== 'light') return;
  if (pendingReturn) positionWaitingLight();
  else positionStrikeHead();
}

function finishDrag(event) {
  if (drag?.id !== event.pointerId) return;
  if (drag.target === 'light' && event.type === 'pointerup') dragLight(event.clientX);
  stopDrag();
}

window.addEventListener('pointerup', finishDrag);
window.addEventListener('pointercancel', finishDrag);

function sliderKey(event, current, move) {
  const step = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[event.key];
  if (!step && event.key !== 'Home' && event.key !== 'End') return;
  event.preventDefault();
  if (step) move(current + step);
  else move(event.key === 'Home' ? 0 : 100);
}

lamp.addEventListener('keydown', event => {
  if (!pendingReturn && event.key !== 'Home') return;
  sliderKey(event, lightLevel, level => {
    setLightPosition(level);
    returnCarriage(event.key === 'Home' ? earlyReturnOffset() : undefined);
    if (!pendingReturn) positionStrikeHead();
  });
});
lamp.addEventListener('blur', () => {
  if (pendingReturn && drag?.target !== 'light') positionWaitingLight();
});
paperGrip.addEventListener('keydown', event => sliderKey(event, paperLevel, setPaperHeight));

function setFocusMode(enabled) {
  document.body.classList.toggle('focus-mode', enabled);
  focusButton.setAttribute('aria-pressed', enabled);
  focusButton.querySelector('.dock-label').textContent = enabled ? 'Sair do foco' : 'Foco';
  (enabled ? writing : focusButton).focus();
}

focusButton.addEventListener('click', () => {
  setFocusMode(!document.body.classList.contains('focus-mode'));
});
window.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (soundMenu.open) {
    soundMenu.open = false;
    soundMenu.querySelector('summary').focus();
  } else if (document.body.classList.contains('focus-mode')) setFocusMode(false);
});

function renderPaperImages() {
  const images = activeDraft().images ?? [];
  paperImages.hidden = images.length === 0;
  paperImages.replaceChildren(...images.map((source, index) => {
    const figure = document.createElement('figure');
    figure.className = 'paper-image';
    const image = document.createElement('img');
    image.src = source;
    image.alt = 'Imagem ' + (index + 1) + ' do caderno';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', 'Remover imagem ' + (index + 1));
    remove.addEventListener('click', () => {
      images.splice(index, 1);
      renderPaperImages();
      showWordCount();
      saveDraftChanges();
      writing.focus({ preventScroll: true });
    });
    figure.append(image, remove);
    return figure;
  }));
}

async function addPaperImages(files) {
  if (!files.length || importingImages) return;
  const draft = activeDraft();
  const images = draft.images ??= [];
  importingImages = true;
  imageStatus.textContent = 'Preparando imagens…';
  let issue = '';
  let added = 0;
  let keptBackground = false;
  try {
    for (const file of files) {
      if (images.length >= 6) {
        issue = 'Cada folha aceita até seis imagens.';
        break;
      }
      try {
        const { source, cutout } = await preparePaperImage(file);
        if (draft.images !== images) break;
        images.push(source);
        const wasSaved = draft.saved;
        if (saveDraftChanges(draft)) {
          added++;
          keptBackground ||= !cutout;
        } else {
          images.pop();
          draft.saved = wasSaved;
          issue = 'O navegador não tem espaço para salvar esta imagem.';
          break;
        }
      } catch (error) {
        issue = error instanceof DOMException ? 'Não foi possível ler a imagem.' : error.message;
      }
    }
    if (activeDraft() === draft) {
      renderPaperImages();
      showWordCount();
      const image = added && paperImages.querySelector('.paper-image:last-child img');
      if (image) {
        await image.decode().catch(() => {});
        if (image.isConnected && activeDraft() === draft) {
          const visiblePaper = feed.getBoundingClientRect();
          const picture = image.getBoundingClientRect();
          if (picture.top < visiblePaper.top + 12) feed.scrollTop += picture.top - visiblePaper.top - 12;
          else if (picture.bottom > visiblePaper.bottom - 12) feed.scrollTop += picture.bottom - visiblePaper.bottom + 12;
        }
      }
    }
    imageStatus.textContent = issue || (keptBackground
      ? 'Imagem em preto e branco adicionada. O fundo foi mantido.'
      : added ? 'Imagem adicionada à folha.' : '');
  } finally {
    importingImages = false;
  }
}

paperWindow.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  paperWindow.classList.add('file-over');
});
paperWindow.addEventListener('dragleave', event => {
  if (!paperWindow.contains(event.relatedTarget)) paperWindow.classList.remove('file-over');
});
paperWindow.addEventListener('drop', event => {
  paperWindow.classList.remove('file-over');
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  addPaperImages([...event.dataTransfer.files]);
});

function draftName(draft) {
  return draft.title.trim() || draft.body.trim().slice(0, 55) || 'Sem título';
}

function draftListItem(draft) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = draftName(draft);
  if (draft.id === state.active) button.setAttribute('aria-current', 'true');
  button.addEventListener('click', () => {
    state.active = draft.id;
    loadPaper();
    save();
    drafts.close();
    writing.focus();
  });
  item.append(button);
  return item;
}

function renderDraftList() {
  const groups = new Map();
  for (const draft of state.items) {
    if (!draft.savedCategory) continue;
    const category = draftCategories.has(draft.savedCategory) ? draft.savedCategory : '';
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(draft);
  }
  draftList.replaceChildren();
  emptyDraftList.hidden = groups.size !== 0;
  draftList.hidden = groups.size === 0;
  for (const [category, label] of draftCategories) {
    if (!groups.has(category)) continue;
    const heading = document.createElement('h2');
    heading.textContent = label;
    const list = document.createElement('ul');
    list.append(...groups.get(category).map(draftListItem));
    draftList.append(heading, list);
  }
}

draftCategory.addEventListener('change', () => {
  activeDraft().category = draftCategory.value;
  const stored = saveDraftChanges();
  categoryStatus.textContent = stored ? '' : 'Não foi possível guardar a categoria.';
  renderDraftList();
});

function openDrafts(message = '') {
  const draft = activeDraft();
  activeDraftName.textContent = draftName(draft);
  draftCategory.value = draftCategories.has(draft.category) ? draft.category : '';
  categoryStatus.textContent = message;
  renderDraftList();
  if (!drafts.open) drafts.showModal();
  if (message) draftCategory.focus();
}

function saveNotebook() {
  const draft = activeDraft();
  if (!draft.category || !draftCategories.has(draft.category)) {
    openDrafts('Escolha uma categoria para salvar o caderno.');
    return;
  }
  const wasSaved = draft.saved;
  const previousCategory = draft.savedCategory;
  draft.saved = true;
  draft.savedCategory = draft.category;
  if (!save()) {
    draft.saved = wasSaved;
    draft.savedCategory = previousCategory;
    if (drafts.open) categoryStatus.textContent = 'Não foi possível salvar o caderno.';
    return;
  }
  if (drafts.open) drafts.close();
  writing.focus();
}

document.querySelector('#drafts-button').addEventListener('click', () => openDrafts());
document.querySelector('#save-button').addEventListener('click', () => {
  openDrafts(activeDraft().category ? '' : 'Escolha uma categoria para salvar o caderno.');
});
document.querySelector('#save-notebook').addEventListener('click', saveNotebook);

document.querySelector('#new-button').addEventListener('click', () => {
  const draft = blankDraft();
  state.items.unshift(draft);
  state.active = draft.id;
  loadPaper();
  save();
  drafts.close();
  writing.focus();
});

clearButton.addEventListener('click', () => clearDialog.showModal());
clearDialog.querySelector('form').addEventListener('submit', event => {
  if (event.submitter?.value !== 'clear') return;
  event.preventDefault();
  clearDialog.close();
  activeDraft().body = '';
  activeDraft().images = [];
  imageStatus.textContent = '';
  showDraft();
  saveDraftChanges();
  writing.focus();
});

downloadButton.addEventListener('click', async () => {
  const draft = activeDraft();
  downloadButton.disabled = true;
  try {
    await downloadLetterPdf({ title: draft.title.trim(), message: draft.body, images: [...(draft.images ?? [])] });
  } catch {
    saved.textContent = 'Não foi possível baixar a carta.';
  } finally {
    downloadButton.disabled = false;
  }
});

volumeControl.value = state.volume;
updateVolume();
lightControl.value = state.light;
sceneControl.value = state.scene;
backgroundColor.value = state.backgroundColor;
updateAppearance();
sizeControl.value = state.fontSize;
updateWritingSize();
showDraft();
save();
