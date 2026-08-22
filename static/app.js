const cameraInput = document.querySelector('#camera-input');
const uploadInput = document.querySelector('#upload-input');
const captureButton = document.querySelector('#capture-button');
const uploadButton = document.querySelector('#upload-button');
const preview = document.querySelector('#preview');
const result = document.querySelector('#result');
const patientName = document.querySelector('#patient-name');
const patientAge = document.querySelector('#patient-age');
const historyList = document.querySelector('#history-list');
const refreshHistory = document.querySelector('#refresh-history');

captureButton.addEventListener('click', () => cameraInput.click());
uploadButton.addEventListener('click', () => uploadInput.click());
cameraInput.addEventListener('change', () => analyzeFile(cameraInput.files?.[0], 'camera'));
uploadInput.addEventListener('change', () => analyzeFile(uploadInput.files?.[0], 'manual upload'));
refreshHistory.addEventListener('click', loadHistory);
loadHistory();

async function analyzeFile(file, inputSource) {
  if (!file) return;
  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
  captureButton.disabled = true;
  uploadButton.disabled = true;
  captureButton.querySelector('span').textContent = 'Reading your photo...';
  result.hidden = true;
  const body = new FormData();
  body.append('image', file);
  body.append('input_source', inputSource);
  body.append('patient_name', patientName.value);
  body.append('patient_age', patientAge.value);
  try {
    const response = await fetch('/api/analyze', { method: 'POST', body });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Analysis failed.');
    renderResult(data);
  } catch (error) {
    renderError(error.message);
  } finally {
    captureButton.disabled = false;
    uploadButton.disabled = false;
    captureButton.querySelector('span').textContent = 'Take picture from camera';
  }
}

function renderResult(data) {
  result.hidden = false;
  const qualityNote = data.quality.issues.length
    ? `<div class="quality-note"><strong>Image quality note</strong><ul>${data.quality.issues.map(issue => `<li>${issue}</li>`).join('')}</ul><span>The estimate is available, but these conditions may reduce reliability.</span></div>`
    : '';
  if (data.crop_preview) preview.src = data.crop_preview;
  const risk = data.anemia_likelihood;
  result.className = `result-panel ${data.needs_blood_test ? 'attention' : 'clear'}`;
  result.innerHTML = `<div class="result-head"><div><p class="eyebrow">${escapeHtml(data.input_source.toUpperCase())} · SCREENING RESULT</p><h3>${data.needs_blood_test ? 'Worth checking further' : 'No strong signal found'}</h3></div><div class="score"><strong>${risk}%</strong><span>anemia likelihood</span></div></div><p class="result-message">${escapeHtml(data.message)}</p><div class="meter"><span style="width:${risk}%"></span></div><div class="metric-row"><span>Model trust score</span><strong>${data.trust_score}/100</strong></div><a class="download-button" href="/api/reports/${data.screening_id}/download">Download PDF report</a>${qualityNote}`;
  loadHistory();
}

function renderError(message) {
  result.hidden = false;
  result.className = 'result-panel retake';
  result.innerHTML = `<p class="eyebrow">SOMETHING WENT WRONG</p><h3>Photo not analyzed.</h3><p>${escapeHtml(message)}</p>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
}

async function loadHistory() {
  try {
    const response = await fetch('/api/patients');
    if (!response.ok) throw new Error('Unable to load history.');
    const records = await response.json();
    if (!records.length) return;
    historyList.innerHTML = records.map(record => `<article class="history-row"><div><strong>${escapeHtml(record.name)}</strong><span>${record.age ? `${record.age} years` : 'Age not provided'} · ${new Date(record.timestamp).toLocaleString()}</span></div><div class="history-result ${record.anemia_detected ? 'attention-text' : ''}">${record.anemia_detected ? 'Follow up advised' : 'No strong signal'}<a href="/api/reports/${record.screening_id}/download">Download</a></div></article>`).join('');
  } catch (_error) {
    historyList.innerHTML = '<p class="empty-history">History is unavailable right now.</p>';
  }
}

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/static/service-worker.js'));
