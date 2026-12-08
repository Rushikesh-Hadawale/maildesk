import('./app.js').catch(() => {
  const status=document.getElementById('status');
  status.className='error';
  status.textContent='MailDesk could not start. Open it from the Firefox Extensions menu. If this is an add-on tab, reload the add-on in about:debugging and reopen MailDesk.';
});
