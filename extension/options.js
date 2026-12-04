// Settings: where the ExamGuard website and server are. Your teacher gives you these links.
const fields = ['frontendUrl', 'apiUrl'];

chrome.storage.local.get([...fields, 'exam']).then((saved) => {
  for (const field of fields) document.getElementById(field).value = saved[field] || '';
  if (saved.exam) document.getElementById('exam').textContent = 'Exam running: AI websites are blocked.';
});

document.getElementById('save').onclick = async () => {
  const values = {};
  for (const field of fields) {
    const value = document.getElementById(field).value.trim();
    if (value) {
      try {
        values[field] = new URL(value).origin;
      } catch {
        document.getElementById('status').textContent = `Not a valid link: ${value}`;
        return;
      }
    }
  }
  await chrome.storage.local.set(values);
  document.getElementById('status').textContent = 'Saved.';
};
