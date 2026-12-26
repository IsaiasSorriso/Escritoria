const composer = document.querySelector('#composer');
const form = document.querySelector('#letter-form');
const message = document.querySelector('#letter-message');
const count = document.querySelector('#letter-count');
const formStatus = document.querySelector('#form-status');
const share = document.querySelector('#share-letter');
const linkField = document.querySelector('#letter-url');
const copyStatus = document.querySelector('#copy-status');
const envelope = document.querySelector('#open-envelope');
const envelopeAction = document.querySelector('#envelope-action');
const paperOut = document.querySelector('#paper-out');
const paperIn = document.querySelector('#paper-in');
const envelopeScene = document.querySelector('#envelope-scene');
const letterTrack = document.querySelector('#letter-track');
const openedLetter = document.querySelector('#opened-letter');
const receivedActions = document.querySelector('#received-letter-actions');
const backToWriting = document.querySelector('#back-to-writing');
const downloadLetter = document.querySelector('#download-letter');
const downloadStatus = document.querySelector('#letter-download-status');
const maxMessageLength = message.maxLength;
const maxPayloadLength = 8000;
const letterScenes = new Set(['classic', 'night', 'forest', 'candle', 'prince', 'custom']);
let letterAppearance;
let receivedLetter;
let letterAnimation;

function encodeLetter(letter) {
  const bytes = new TextEncoder().encode(JSON.stringify(letter));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decodeLetter(payload) {
  if (payload.length > maxPayloadLength || !/^[a-z\d_-]+$/i.test(payload)) return;
  try {
    const binary = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const letter = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (typeof letter?.message !== 'string' || !letter.message.trim() || letter.message.length > maxMessageLength ||
      typeof letter.recipient !== 'string' || letter.recipient.length > 60 ||
      typeof letter.sender !== 'string' || letter.sender.length > 60) return;
    return letter;
  } catch {
    // A truncated or malformed link cannot be opened.
  }
}

function composerAppearance() {
  const params = new URLSearchParams(location.search);
  if (params.has('scene')) return { scene: params.get('scene'), color: params.get('color') };
  try {
    const saved = JSON.parse(localStorage.getItem('escritoria.cadernos.v1'));
    return { scene: saved?.scene, color: saved?.backgroundColor };
  } catch {
    return {};
  }
}

function applyLetterAppearance(appearance) {
  const scene = letterScenes.has(appearance?.scene) ? appearance.scene : 'classic';
  const color = scene === 'custom' && typeof appearance.color === 'string' && /^#[0-9a-f]{6}$/i.test(appearance.color)
    ? appearance.color
    : '#322932';
  document.body.dataset.scene = scene;
  document.body.style.setProperty('--custom-scene', color);
  letterAppearance = scene === 'custom' ? { scene, color } : { scene };
}

function refreshComposer() {
  count.textContent = `${message.value.length} / ${maxMessageLength}`;
  formStatus.hidden = true;
  copyStatus.textContent = '';
  share.hidden = true;
}

function openReceivedLetter(letter) {
  receivedLetter = letter;
  composer.hidden = true;
  document.querySelector('#delivery').hidden = false;
  document.querySelector('#delivery-title').textContent = letter.recipient
    ? 'Uma carta para ' + letter.recipient
    : 'Uma carta para você';
  document.querySelector('#delivery-from').textContent = letter.sender ? 'De ' + letter.sender : '';
  document.querySelector('#letter-recipient').textContent = letter.recipient ? 'Para ' + letter.recipient : '';
  document.querySelector('#opened-message').textContent = letter.message;
  document.querySelector('#letter-sender').textContent = letter.sender;
}

function playPaperSound(sound) {
  const otherSound = sound === paperOut ? paperIn : paperOut;
  otherSound.pause();
  let volume = 75;
  try {
    const saved = JSON.parse(localStorage.getItem('escritoria.cadernos.v1'));
    if (saved?.sound === false) return;
    if (Number.isInteger(saved?.volume) && saved.volume >= 0 && saved.volume <= 100) volume = saved.volume;
  } catch {
    // Play at the default volume when local preferences are unavailable.
  }
  if (volume === 0) return;
  sound.volume = volume / 100;
  const skipLeadIn = sound === paperOut && matchMedia('(prefers-reduced-motion: reduce)').matches;
  sound.currentTime = skipLeadIn ? 0.39 : 0;
  void sound.play().catch(() => {});
}

function afterLetterAnimation(name, finish) {
  const animation = letterTrack.getAnimations().find(candidate => candidate.animationName === name);
  letterAnimation = animation;
  if (!animation) {
    finish();
    return;
  }
  const complete = () => {
    if (letterAnimation !== animation) return;
    letterAnimation = undefined;
    finish();
  };
  animation.finished.then(complete, complete);
}

function resetEnvelope() {
  letterAnimation = undefined;
  envelopeScene.classList.remove('is-open', 'is-revealed', 'is-closing');
  envelope.setAttribute('aria-expanded', 'false');
  envelope.disabled = false;
  envelopeAction.hidden = false;
  openedLetter.hidden = true;
  receivedActions.hidden = true;
  backToWriting.hidden = false;
  downloadStatus.textContent = '';
  document.body.classList.remove('letter-open');
}

envelope.addEventListener('click', () => {
  envelopeScene.classList.add('is-open');
  envelope.setAttribute('aria-expanded', 'true');
  envelope.disabled = true;
  envelopeAction.hidden = true;
  openedLetter.hidden = false;
  playPaperSound(paperOut);
  afterLetterAnimation('draw-letter', () => {
    envelopeScene.classList.add('is-revealed');
    receivedActions.hidden = false;
    backToWriting.hidden = true;
    document.body.classList.add('letter-open');
    openedLetter.focus({ preventScroll: true });
    openedLetter.scrollIntoView({ block: 'nearest' });
  });
});

function returnLetterToEnvelope() {
  if (!envelopeScene.classList.contains('is-revealed')) return;
  envelopeScene.classList.add('is-closing');
  envelopeScene.classList.remove('is-revealed');
  openedLetter.scrollIntoView({ block: 'start' });
  playPaperSound(paperIn);
  afterLetterAnimation('return-letter', () => {
    resetEnvelope();
    envelope.focus({ preventScroll: true });
    envelope.scrollIntoView({ block: 'nearest' });
  });
}

openedLetter.addEventListener('click', () => {
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && openedLetter.contains(selection.anchorNode)) return;
  returnLetterToEnvelope();
});

openedLetter.addEventListener('keydown', event => {
  if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat) return;
  event.preventDefault();
  returnLetterToEnvelope();
});

downloadLetter.addEventListener('click', async () => {
  if (!receivedLetter) return;
  downloadLetter.disabled = true;
  downloadStatus.textContent = '';
  try {
    await downloadLetterPdf(receivedLetter);
  } catch {
    downloadStatus.textContent = 'Não foi possível baixar a carta.';
  } finally {
    downloadLetter.disabled = false;
  }
});

form.addEventListener('input', refreshComposer);
form.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(form);
  const letter = {
    recipient: fields.get('recipient').trim(),
    sender: fields.get('sender').trim(),
    message: fields.get('message').trim(),
    ...(letterAppearance.scene === 'classic' ? {} : { appearance: letterAppearance }),
  };
  if (!letter.message) {
    formStatus.textContent = 'Escreva uma mensagem para gerar o link.';
    formStatus.hidden = false;
    message.focus();
    return;
  }
  const encoded = encodeLetter(letter);
  if (encoded.length > maxPayloadLength) {
    formStatus.textContent = 'A carta ficou grande demais para o link. Encurte a mensagem.';
    formStatus.hidden = false;
    message.focus();
    return;
  }
  const url = location.protocol === 'file:'
    ? new URL('https://isaiassorriso.github.io/Escritoria/carta.html')
    : new URL(location.pathname, location.origin);
  url.hash = 'carta=' + encoded;
  linkField.value = url.href;
  document.querySelector('#preview-letter').href = url.href;
  const invitation = 'Escrevi uma carta para você na Escritoria. Abra o envelope 💌\n' + url.href;
  const whatsapp = new URL('https://wa.me/');
  whatsapp.searchParams.set('text', invitation);
  document.querySelector('#whatsapp-letter').href = whatsapp.href;
  share.hidden = false;
  linkField.focus({ preventScroll: true });
});

document.querySelector('#copy-letter').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(linkField.value);
    copyStatus.textContent = 'Link copiado.';
  } catch {
    linkField.focus();
    linkField.select();
    copyStatus.textContent = 'O link está selecionado para copiar.';
  }
});

function showLetterPage() {
  const payload = new URLSearchParams(location.hash.slice(1)).get('carta');
  composer.hidden = payload !== null;
  receivedLetter = undefined;
  paperOut.pause();
  paperIn.pause();
  resetEnvelope();
  document.querySelector('#delivery').hidden = true;
  document.querySelector('#invalid-letter').hidden = true;
  if (payload !== null) {
    const letter = decodeLetter(payload);
    applyLetterAppearance(letter?.appearance);
    if (letter) openReceivedLetter(letter);
    else document.querySelector('#invalid-letter').hidden = false;
  } else {
    applyLetterAppearance(composerAppearance());
  }
}

if (!location.hash) {
  let editorText = null;
  try {
    editorText = sessionStorage.getItem('escritoria.carta.texto');
    sessionStorage.removeItem('escritoria.carta.texto');
  } catch {
    // A saved notebook can still supply the letter text.
  }
  if (editorText === null) {
    try {
      const saved = JSON.parse(localStorage.getItem('escritoria.cadernos.v1'));
      editorText = saved?.items.find(item => item.id === saved.active)?.body;
    } catch {
      // The composer is also usable without access to saved notebooks.
    }
  }
  if (typeof editorText === 'string' && editorText.length <= maxMessageLength) message.value = editorText;
  refreshComposer();
}

window.addEventListener('hashchange', showLetterPage);
showLetterPage();
