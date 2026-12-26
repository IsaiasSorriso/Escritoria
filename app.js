const storageKey = 'escritoria.cadernos.v1';
const letterDraftKey = 'escritoria.carta.texto';
const compactPaperFraction = 0.29;
const maxEffectsGain = 4;
const returnDingGain = 0.75;
const title = document.querySelector('#title');
const writing = document.querySelector('#writing');
const paperImages = document.querySelector('#paper-images');
const imageStatus = document.querySelector('#image-status');
const cropDialog = document.querySelector('#crop-dialog');
const cropForm = document.querySelector('#crop-form');
const cropImage = document.querySelector('#crop-image');
const cropFrame = document.querySelector('#crop-frame');
const cropPreview = cropFrame.parentElement;
const cropStatus = document.querySelector('#crop-status');
const cropSelectedButton = document.querySelector('#crop-selected-image');
const imageActions = document.querySelector('#image-actions');
const downloadButton = document.querySelector('#download-button');
const shareDialog = document.querySelector('#share-dialog');
const shareStatus = document.querySelector('#share-status');
const sendLetter = document.querySelector('#send-letter');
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
const soundButton = document.querySelector('#mute-button');
const returnDing = document.querySelector('#return-ding');
const volumeControl = document.querySelector('#effects-volume');
const volumeValue = document.querySelector('#volume-value');
const appearance = document.querySelector('#appearance');
const saveMode = document.querySelector('#save-mode');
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
    if (Array.isArray(stored?.items)) {
      if (!stored.items.some(item => item.id === stored.active)) {
        const draft = blankDraft();
        stored.items.unshift(draft);
        stored.active = draft.id;
      }
      return stored;
    }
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
const storedNotebooks = new Map(state.items
  .filter(draft => draft.savedCategory || draft.category || draft.title || draft.body || draft.images?.length)
  .map(draft => [draft.id, structuredClone(draft)]));
state.autoSave = state.autoSave === true;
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
let cropTarget;
let cropGesture;
let selectedPaperImage;
let editSelection;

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

function hasCategory(draft) {
  return Boolean(draft.category && draftCategories.has(draft.category));
}

function updateSaveStatus() {
  const draft = activeDraft();
  if (draft.saved) {
    saved.textContent = 'Salvo neste navegador';
  } else if (state.autoSave && !hasCategory(draft)) {
    saved.textContent = 'Escolha uma categoria para salvar automaticamente';
  } else {
    saved.textContent = draft.title || draft.body || draft.images?.length || draft.savedCategory || draft.category
      ? 'Alterações não salvas' : '';
  }
}

function save() {
  try {
    const items = state.items.map(draft => storedNotebooks.get(draft.id)).filter(Boolean);
    const active = storedNotebooks.has(state.active) ? state.active : null;
    localStorage.setItem(storageKey, JSON.stringify({ ...state, active, items }));
    updateSaveStatus();
    return true;
  } catch {
    saved.textContent = 'Falha ao salvar. Baixe seu texto.';
    return false;
  }
}

function saveDraftChanges(draft = activeDraft()) {
  draft.saved = false;
  if (state.autoSave && hasCategory(draft)) return storeNotebook(draft);
  updateSaveStatus();
  return true;
}

function storeNotebook(draft) {
  const previous = storedNotebooks.get(draft.id);
  const wasSaved = draft.saved;
  const previousCategory = draft.savedCategory;
  draft.saved = true;
  draft.savedCategory = draft.category;
  storedNotebooks.set(draft.id, structuredClone(draft));
  if (save()) return true;
  draft.saved = wasSaved;
  draft.savedCategory = previousCategory;
  if (previous) storedNotebooks.set(draft.id, previous);
  else storedNotebooks.delete(draft.id);
  return false;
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
  editSelection = undefined;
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
  const previousText = writing.value;
  editSelection = [offset, offset];
  writing.setRangeText('\n' + text, offset, offset, 'end');
  writing.focus({ preventScroll: true });
  writing.dispatchEvent(new InputEvent('input'));
  if (writing.value === previousText) return;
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

function playChime(context, notes, delay = 0) {
  const start = context.currentTime + delay;
  for (const [frequency, strength, decay] of notes) {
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

function playBell() {
  const context = audioContext();
  if (context) playChime(context, [[1480, 0.075, 0.42], [2212, 0.045, 0.23], [3527, 0.025, 0.13]]);
}

function playReturnDing() {
  if (state.sound && state.volume > 0) {
    returnDing.currentTime = 0;
    void returnDing.play().catch(() => {});
  }
}

function playCarriage() {
  playReturnDing();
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
  if (!composing) editSelection = [writing.selectionStart, writing.selectionEnd];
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
  if (composing) return;
  clearCarriageReturn();
  const draft = activeDraft();
  const selection = editSelection ?? [draft.body.length, draft.body.length];
  editSelection = undefined;
  sizePaper();
  if (draft.images?.length && !event.inputType?.startsWith('delete') &&
    paperTextRects(draft.images.map(imageBox)).length) {
    writing.value = draft.body;
    writing.setSelectionRange(...selection);
    sizePaper();
    positionStrikeHead();
    imageStatus.textContent = 'Há uma imagem nesse espaço. Mova a imagem ou escreva em outra parte.';
    return;
  }
  draft.body = writing.value;
  showWordCount();
  followTyping();
  const previousLine = caretLine;
  const nextLine = positionStrikeHead();
  const lineBreak = event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph';
  if (!composing && (lineBreak || ['insertText', 'deleteContentBackward'].includes(event.inputType))) {
    const advanceLine = lineBreak || nextLine > previousLine;
    if (advanceLine) advancePaper();
    else animateStrike(false);
    if (lineBreak) playReturnDing();
    playKey(advanceLine);
  }
  if (event.inputType === 'insertText' && !composing && atWritingEnd() && wouldWrap('M')) waitForCarriage();
  saveDraftChanges();
});
writing.addEventListener('selectionchange', positionStrikeHead);
writing.addEventListener('click', positionStrikeHead);
writing.addEventListener('keyup', positionStrikeHead);
writing.addEventListener('compositionstart', () => {
  editSelection = [writing.selectionStart, writing.selectionEnd];
  composing = true;
});
writing.addEventListener('compositionend', () => {
  composing = false;
  if (writing.value !== activeDraft().body) writing.dispatchEvent(new InputEvent('input'));
  positionStrikeHead();
});
window.addEventListener('resize', () => {
  updateImageExtent();
  (activeDraft().images ?? []).forEach((image, index) => {
    if (paperImages.children[index]) positionImage(paperImages.children[index], image);
  });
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
  volumeValue.textContent = state.volume + '%';
  returnDing.volume = returnDingGain * state.volume / 100;
  if (!state.sound || state.volume === 0) returnDing.pause();
  if (effectsGain) {
    effectsGain.gain.value = maxEffectsGain * state.volume / 100;
  }
}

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
  const letterParams = new URLSearchParams({ scene: state.scene });
  if (state.scene === 'custom') letterParams.set('color', state.backgroundColor);
  sendLetter.href = './carta.html?' + letterParams;
}

function updateWritingSize() {
  const size = state.fontSize + 'px';
  document.body.style.setProperty('--writing-size', size);
  sizeValue.textContent = state.fontSize + ' px';
}

document.querySelector('#menu-button').addEventListener('click', () => appearance.showModal());
saveMode.addEventListener('change', () => {
  state.autoSave = saveMode.value === 'automatic';
  const draft = activeDraft();
  if (state.autoSave && !draft.saved && hasCategory(draft)) storeNotebook(draft);
  else save();
});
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
  if (event.key === 'Escape' && document.body.classList.contains('focus-mode')) setFocusMode(false);
});

function imageBox(image) {
  const width = paper.clientWidth;
  return { x: image.x * width, y: image.y, width: image.width * width, height: image.height * width };
}

function intersects(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y;
}

function paperTextRects(targets) {
  if (!writing.value.trim()) return [];
  caretMirror.style.width = writing.clientWidth + 'px';
  caretPrefix.data = writing.value;
  caretTail.textContent = '';
  const mirror = caretMirror.getBoundingClientRect();
  const editor = writing.getBoundingClientRect();
  const sheet = paper.getBoundingClientRect();
  const left = editor.left - sheet.left - mirror.left;
  const top = editor.top - sheet.top - mirror.top;
  const box = rect => ({ x: rect.x + left, y: rect.y + top, width: rect.width, height: rect.height });
  const range = document.createRange();
  if (targets) {
    range.selectNodeContents(caretPrefix);
    if (![...range.getClientRects()].some(rect => targets.some(target => intersects(box(rect), target)))) return [];
  }
  const rectangles = [];
  for (const word of writing.value.matchAll(/\S+/gu)) {
    range.setStart(caretPrefix, word.index);
    range.setEnd(caretPrefix, word.index + word[0].length);
    for (const rect of range.getClientRects()) {
      const bounds = box(rect);
      if (targets) {
        if (targets.some(target => intersects(bounds, target))) return [bounds];
      } else rectangles.push(bounds);
    }
  }
  return rectangles;
}

function updateImageExtent() {
  const images = activeDraft().images ?? [];
  const bottom = Math.max(0, ...images.map(image => image.y + image.height * paper.clientWidth + 12));
  paper.style.setProperty('--image-extent', bottom + 'px');
}

function positionImage(figure, image) {
  figure.style.left = image.x * 100 + '%';
  figure.style.top = image.y + 'px';
  figure.style.width = image.width * 100 + '%';
  figure.style.aspectRatio = image.width + ' / ' + image.height;
  figure.classList.toggle('image-tools-inset', (1 - image.x - image.width) * paper.clientWidth < 48);
}

function adjustImage(figure, image, start, mode, dx, dy, text) {
  const sheetWidth = paper.clientWidth;
  const sheetHeight = paper.clientHeight;
  const clamp = (number, min, max) => Math.max(min, Math.min(max, number));
  const next = { ...start };
  if (mode === 'move') {
    next.x = clamp(start.x + dx, 0, sheetWidth - start.width);
    next.y = clamp(start.y + dy, 0, sheetHeight - start.height);
  } else {
    if (mode !== 'height') next.width = clamp(start.width + dx, 28, sheetWidth - start.x);
    if (mode !== 'width') next.height = clamp(start.height + dy, 28, sheetHeight - start.y);
  }
  if (text.some(rect => intersects(next, rect))) {
    imageStatus.textContent = 'A imagem não pode cobrir uma palavra.';
    return false;
  }
  const current = imageBox(image);
  if (next.x === current.x && next.y === current.y && next.width === current.width && next.height === current.height) {
    return false;
  }
  image.x = next.x / sheetWidth;
  image.y = next.y;
  image.width = next.width / sheetWidth;
  image.height = next.height / sheetWidth;
  positionImage(figure, image);
  imageStatus.textContent = '';
  return true;
}

function bindImageControls(figure, image) {
  let gesture;
  figure.addEventListener('pointerdown', event => {
    if (gesture || !event.isPrimary || event.button !== 0 || event.target.closest('.image-remove, .image-crop')) return;
    event.preventDefault();
    const handle = event.target.closest('[data-resize]');
    (handle ?? figure.querySelector('.image-move')).focus({ preventScroll: true });
    const controller = new AbortController();
    gesture = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      mode: handle?.dataset.resize ?? 'move', start: imageBox(image),
      original: { ...image }, text: paperTextRects(), controller,
    };
    figure.setPointerCapture(event.pointerId);
    window.addEventListener('pointermove', move, { signal: controller.signal });
    window.addEventListener('pointerup', finish, { signal: controller.signal });
    window.addEventListener('pointercancel', finish, { signal: controller.signal });
  });

  function move(event) {
    if (event.pointerId !== gesture?.id) return;
    if (!figure.isConnected || (event.pointerType === 'mouse' && event.buttons === 0)) {
      finish(event);
      return;
    }
    adjustImage(figure, image, gesture.start, gesture.mode, event.clientX - gesture.x, event.clientY - gesture.y, gesture.text);
  }

  function finish(event) {
    if (event.pointerId !== gesture?.id) return;
    if (event.type !== 'pointerup' || !figure.isConnected) {
      Object.assign(image, gesture.original);
      positionImage(figure, image);
    } else {
      adjustImage(figure, image, gesture.start, gesture.mode, event.clientX - gesture.x, event.clientY - gesture.y, gesture.text);
      if (['x', 'y', 'width', 'height'].some(key => image[key] !== gesture.original[key])) {
        updateImageExtent();
        saveDraftChanges();
      }
    }
    gesture.controller.abort();
    gesture = undefined;
  }
  figure.addEventListener('keydown', event => {
    if (event.target.closest('.image-remove, .image-crop')) return;
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const mode = event.target.dataset.resize ?? 'move';
    const step = event.shiftKey ? 16 : 5;
    if (adjustImage(figure, image, imageBox(image), mode, direction[0] * step, direction[1] * step, paperTextRects())) {
      updateImageExtent();
      saveDraftChanges();
    }
  });
}

function setCropEdges(edges) {
  cropTarget.edges = edges;
  cropPreview.style.setProperty('--crop-inset', `${edges.top}% ${edges.right}% ${edges.bottom}% ${edges.left}%`);
}

function moveCropEdges(handle, start, dx, dy) {
  const { width, height } = cropImage.getBoundingClientRect();
  if (!width || !height) return;
  const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
  const shift = { left: dx, right: -dx, top: dy, bottom: -dy };
  const edges = { ...start };
  for (const edge of handle.dataset.cropEdges.split(' ')) {
    const span = edge === 'left' || edge === 'right' ? width : height;
    const minSize = Math.min(40, Math.max(5, 2600 / span));
    edges[edge] = Math.max(0, Math.min(100 - minSize - start[opposite[edge]], start[edge] + 100 * shift[edge] / span));
  }
  setCropEdges(edges);
}

function openCrop(draft, placement) {
  cropTarget = { draft, placement };
  cropImage.src = placement.source;
  cropStatus.textContent = '';
  setCropEdges({ top: 0, right: 0, bottom: 0, left: 0 });
  cropDialog.showModal();
}

cropImage.addEventListener('load', () => {
  cropPreview.style.setProperty('--crop-aspect', cropImage.naturalWidth / cropImage.naturalHeight);
});

cropFrame.addEventListener('pointerdown', event => {
  const handle = event.target.closest('[data-crop-edges]');
  if (!handle || !cropTarget || cropGesture || !event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  const start = cropTarget.edges;
  const { clientX, clientY, pointerId } = event;
  const controller = new AbortController();
  cropGesture = controller;
  handle.setPointerCapture(pointerId);
  const move = event => {
    if (event.pointerId === pointerId && cropTarget) moveCropEdges(handle, start, event.clientX - clientX, event.clientY - clientY);
  };
  const finish = event => {
    if (event.pointerId !== pointerId) return;
    if (event.type === 'pointerup') move(event);
    else if (cropTarget) setCropEdges(start);
    controller.abort();
    cropGesture = undefined;
  };
  window.addEventListener('pointermove', move, { signal: controller.signal });
  window.addEventListener('pointerup', finish, { signal: controller.signal });
  window.addEventListener('pointercancel', finish, { signal: controller.signal });
});

cropFrame.addEventListener('keydown', event => {
  const handle = event.target.closest('[data-crop-edges]');
  const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (!handle || !direction || !cropTarget) return;
  event.preventDefault();
  const step = event.shiftKey ? 12 : 3;
  moveCropEdges(handle, cropTarget.edges, direction[0] * step, direction[1] * step);
});

function renderCroppedImage(image, edges, mimeType) {
  const left = Math.floor(image.naturalWidth * edges.left / 100);
  const top = Math.floor(image.naturalHeight * edges.top / 100);
  const right = Math.ceil(image.naturalWidth * (1 - edges.right / 100));
  const bottom = Math.ceil(image.naturalHeight * (1 - edges.bottom / 100));
  const canvas = document.createElement('canvas');
  canvas.width = right - left;
  canvas.height = bottom - top;
  canvas.getContext('2d').drawImage(image, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(mimeType, 0.9);
}

cropSelectedButton.addEventListener('click', () => {
  if (selectedPaperImage) openCrop(activeDraft(), selectedPaperImage);
});
document.querySelector('#center-selected-image').addEventListener('click', () => {
  const image = selectedPaperImage;
  if (!image) return;
  const index = activeDraft().images.indexOf(image);
  const figure = paperImages.children[index];
  const start = imageBox(image);
  const dx = (paper.clientWidth - start.width) / 2 - start.x;
  if (figure && adjustImage(figure, image, start, 'move', dx, 0, paperTextRects())) saveDraftChanges();
});
cropDialog.addEventListener('close', () => {
  cropGesture?.abort();
  cropGesture = undefined;
  cropTarget = undefined;
});
cropForm.addEventListener('submit', async event => {
  if (event.submitter?.value !== 'crop' || !cropTarget) return;
  event.preventDefault();
  const edges = cropTarget.edges;
  if (!Object.values(edges).some(Boolean)) {
    cropDialog.close();
    return;
  }
  const target = cropTarget;
  const { draft, placement } = target;
  event.submitter.disabled = true;
  try {
    await cropImage.decode();
    if (!cropDialog.open || cropTarget !== target || !draft.images.includes(placement)) return;
    const mimeType = placement.source.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png';
    const source = renderCroppedImage(cropImage, edges, mimeType);
    const original = { ...placement };
    const wasSaved = draft.saved;
    placement.source = source;
    placement.x += original.width * edges.left / 100;
    placement.y += imageBox(original).height * edges.top / 100;
    placement.width *= 1 - (edges.left + edges.right) / 100;
    placement.height *= 1 - (edges.top + edges.bottom) / 100;
    if (!saveDraftChanges(draft)) {
      Object.assign(placement, original);
      draft.saved = wasSaved;
      cropStatus.textContent = 'Não foi possível salvar o recorte.';
      return;
    }
    cropDialog.close();
    renderPaperImages();
    paperImages.querySelectorAll('.image-crop')[draft.images.indexOf(placement)]?.focus({ preventScroll: true });
  } catch {
    cropStatus.textContent = 'Não foi possível recortar a imagem.';
  } finally {
    event.submitter.disabled = false;
  }
});

function renderPaperImages() {
  const draft = activeDraft();
  let images = draft.images ?? [];
  if (images.some(image => typeof image === 'string')) {
    const sheetWidth = paper.clientWidth;
    const columns = Math.max(1, Math.floor((sheetWidth - 36) / 145));
    const width = Math.min(128, (sheetWidth - 36) / columns);
    images = images.map((image, index) => typeof image === 'string' ? {
      source: image, x: (18 + index % columns * (width + 10)) / sheetWidth,
      y: 26 + Math.floor(index / columns) * 106, width: width / sheetWidth, height: 96 / sheetWidth,
    } : image);
    draft.images = images;
    draft.imageTextTop = 32 + Math.ceil(images.length / columns) * 106;
  }
  paper.classList.toggle('has-images', images.length > 0);
  if (images.length) paper.style.setProperty('--image-text-top', (draft.imageTextTop ?? 32) + 'px');
  updateImageExtent();
  paperImages.hidden = images.length === 0;
  imageActions.hidden = images.length === 0;
  if (!images.includes(selectedPaperImage)) selectedPaperImage = images.at(-1);
  paperImages.replaceChildren(...images.map((placement, index) => {
    const figure = document.createElement('figure');
    figure.className = 'paper-image';
    figure.addEventListener('focusin', () => { selectedPaperImage = placement; });
    positionImage(figure, placement);
    const image = document.createElement('img');
    image.src = placement.source;
    image.draggable = false;
    image.alt = 'Imagem ' + (index + 1) + ' do caderno';
    const remove = document.createElement('button');
    remove.className = 'image-remove';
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
    const move = document.createElement('button');
    move.type = 'button';
    move.className = 'image-move';
    move.setAttribute('aria-label', 'Mover imagem ' + (index + 1) + '. Use as setas.');
    move.append(image);
    const crop = document.createElement('button');
    crop.type = 'button';
    crop.className = 'image-crop';
    crop.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8.1 8.1 12.9 12.9m-12.9-5.1 4.1-4.2m3.6-3.6L21 3"/></svg>';
    crop.setAttribute('aria-label', 'Recortar imagem ' + (index + 1));
    crop.title = 'Recortar imagem';
    crop.setAttribute('aria-haspopup', 'dialog');
    crop.addEventListener('click', () => openCrop(draft, placement));
    figure.append(move, crop, remove);
    for (const [mode, icon, label] of [
      ['width', '↔', 'Ajustar largura'], ['height', '↕', 'Ajustar altura'], ['both', '↘', 'Ajustar tamanho'],
    ]) {
      const handle = document.createElement('button');
      handle.className = 'image-resize';
      handle.type = 'button';
      handle.textContent = icon;
      handle.dataset.resize = mode;
      handle.setAttribute('aria-label', label);
      handle.title = label;
      figure.append(handle);
    }
    bindImageControls(figure, placement);
    return figure;
  }));
}

async function addPaperImages(files, dropY) {
  if (!files.length || importingImages) return;
  const draft = activeDraft();
  const images = draft.images ??= [];
  importingImages = true;
  imageStatus.textContent = 'Preparando imagens…';
  let issue = '';
  let added = 0;
  let keptBackground = false;
  let nextY;
  try {
    for (const file of files) {
      if (images.length >= 6) {
        issue = 'Cada folha aceita até seis imagens.';
        break;
      }
      try {
        const { source, cutout, width, height } = await preparePaperImage(file);
        if (draft.images !== images || activeDraft() !== draft) break;
        const sheetWidth = paper.clientWidth;
        const sheetHeight = paper.clientHeight;
        const scale = Math.min(180 / width, 145 / height, sheetWidth * 0.6 / width);
        const pictureWidth = Math.max(28, width * scale);
        const pictureHeight = Math.max(28, height * scale);
        const x = (sheetWidth - pictureWidth) / 2;
        const y = nextY ?? Math.max(0, Math.min(sheetHeight - pictureHeight, dropY - pictureHeight / 2));
        const placement = { source, x: x / sheetWidth, y, width: pictureWidth / sheetWidth, height: pictureHeight / sheetWidth };
        if (paperTextRects([imageBox(placement)]).length) {
          issue = 'Solte a imagem numa altura da folha em que o centro esteja livre.';
          continue;
        }
        if (!images.length) draft.imageTextTop = writing.offsetTop;
        images.push(placement);
        const wasSaved = draft.saved;
        if (saveDraftChanges(draft)) {
          added++;
          nextY = y + pictureHeight + 12;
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
      if (added) selectedPaperImage = images.at(-1);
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
  const sheet = paper.getBoundingClientRect();
  addPaperImages([...event.dataTransfer.files], event.clientY - sheet.top);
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
  if (!hasCategory(draft)) {
    openDrafts('Escolha uma categoria para salvar o caderno.');
    return;
  }
  if (!storeNotebook(draft)) {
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
document.querySelector('#share-button').addEventListener('click', () => {
  shareStatus.textContent = '';
  shareDialog.showModal();
});

sendLetter.addEventListener('click', () => {
  try {
    sessionStorage.setItem(letterDraftKey, writing.value);
  } catch {
    // The letter composer can still open with its own blank page.
  }
});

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
  shareStatus.textContent = 'Preparando a carta…';
  try {
    await downloadLetterPdf({ title: draft.title.trim(), message: draft.body, images: (draft.images ?? []).map(image => image.source) });
    shareStatus.textContent = 'Download iniciado.';
  } catch {
    shareStatus.textContent = 'Não foi possível baixar a carta.';
  } finally {
    downloadButton.disabled = false;
  }
});

volumeControl.value = state.volume;
saveMode.value = state.autoSave ? 'automatic' : 'manual';
updateVolume();
lightControl.value = state.light;
sceneControl.value = state.scene;
backgroundColor.value = state.backgroundColor;
updateAppearance();
sizeControl.value = state.fontSize;
updateWritingSize();
showDraft();
save();
