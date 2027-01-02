// MyHandyBox - developed by Aseem Sharma
// The master passphrase: the header button, the unlock dialog, and a helper that
// asks for the passphrase when an action turns out to need it.
// Needs the shared files (common.js ...). Pages that use it must have <button id="vault-button">.

let vault = { exists: false, unlocked: false };
let onVaultChange = () => {};
let unlockParts = null;

async function refreshVault() {
  vault = await api('/api/vault');
  const button = document.getElementById('vault-button');
  if (button) button.textContent = vault.unlocked ? '🔓 Lock secrets' : '🔒 Unlock secrets';
}

// Wire up the header button. onChange runs after the vault is locked or unlocked.
async function initVaultButton(onChange) {
  onVaultChange = onChange;
  await refreshVault();
  // The vault also locks by itself (see the setting): notice it, so that what was shown is hidden again.
  const notice = async () => {
    const was = vault.unlocked;
    await refreshVault();
    if (!was || vault.unlocked) return;
    document.dispatchEvent(new Event('vault-locked'));         // for what a page shows outside onChange
    await onVaultChange();
  };
  const quietly = () => notice().catch(() => {});           // silent-ok: the server is not running; the next action says so
  window.addEventListener('focus', quietly);
  setInterval(() => { if (vault.unlocked) quietly(); }, 30000);
  document.getElementById('vault-button').addEventListener('click', async () => {
    if (vault.unlocked) { await api('/api/vault/lock', {}); await refreshVault(); await onVaultChange(); }
    else await askToUnlock();
  });
}

// Run an API action; if it fails because secrets are locked, ask for the passphrase and try once more.
// If the person closes the passphrase dialog the error has code "cancelled": callers ignore it quietly,
// because cancelling is not a mistake worth a message.
async function withUnlock(action) {
  try {
    return await action();
  } catch (error) {
    if (error.code !== 'vault-locked') throw error;
    if (!(await askToUnlock())) throw Object.assign(new Error('Cancelled'), { code: 'cancelled' });
    return await action();
  }
}

// Shows the dialog. Returns true once secrets are unlocked.
async function askToUnlock() {
  const creating = !vault.exists;
  const ui = unlockParts ??= buildUnlockDialog();

  ui.title.textContent = creating ? 'Create a master password' : 'Unlock secrets';
  ui.help.textContent = creating
    ? 'Secrets and passwords are encrypted with this master password (at least 10 characters). It is not stored anywhere. If you forget it, what it protects cannot be recovered, so keep it safe.'
    : 'Enter your master password. It is only kept in memory until you lock or quit, or it locks itself after a while without use.';
  ui.confirmRow.hidden = !creating;
  ui.ok.textContent = creating ? 'Create' : 'Unlock';
  ui.pass.value = ui.pass2.value = '';
  ui.error.textContent = '';

  while (true) {
    if ((await openDialog(ui.dialog)) !== 'ok') return false;

    if (creating && ui.pass.value !== ui.pass2.value) { ui.error.textContent = 'The two passwords do not match.'; continue; }
    const { result } = await api('/api/vault/unlock', { passphrase: ui.pass.value });
    if (result === 'TooShort') { ui.error.textContent = 'Use at least 10 characters.'; continue; }
    if (result === 'WrongPassphrase') { ui.error.textContent = 'That password is not right.'; continue; }

    await refreshVault();
    await onVaultChange();
    return true;
  }
}

function buildUnlockDialog() {
  const title = h('h3');
  const help = h('p', { class: 'muted small', style: 'margin:0' });
  const pass = h('input', { type: 'password', autocomplete: 'off' });
  const pass2 = h('input', { type: 'password', autocomplete: 'off' });
  const master = passwordBox('Master password', pass), confirmRow = passwordBox('Type it again', pass2);
  const error = h('div', { class: 'error-text' });
  // The main button comes first so Enter presses it; CSS shows it on the right.
  const ok = h('button', { class: 'btn primary', value: 'ok' });
  const dialog = h('dialog', {}, h('form', { method: 'dialog' },
    h('div', {}, title, help),
    master, confirmRow, error,
    h('div', { class: 'buttons' }, ok, h('button', { class: 'btn', value: 'cancel' }, 'Cancel'))));
  dialog.dataset.noGuard = '1';                 // a passphrase is not something to warn about losing
  dialog.addEventListener('close', () => { master.conceal(); confirmRow.conceal(); });      // hidden again next time
  document.body.append(dialog);
  return { dialog, title, help, pass, pass2, confirmRow, error, ok };
}
