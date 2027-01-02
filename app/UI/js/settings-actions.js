// MyHandyBox
// Developed by Aseem Sharma
//
// Things the Settings page DOES, as opposed to values it saves: change the master passphrase (in the Security group), remove
// the tags nothing carries any more (Tags) and empty the deleted items (Deleted items). All take effect at once, without the
// page's Save button. Needs the shared files (common.js ...).

function settingsActions() {
  // ---- master passphrase
  const change = h('button', { type: 'button', class: 'btn small', disabled: true, onclick: () => changePassphrase() }, 'Change master password…');
  const note = h('p', { class: 'muted small', id: 'passphrase-note' });
  const passphraseRow = h('div', { class: 'setting setting-action' }, h('b', {}, 'Master password'), h('span', { class: 'setting-where' }, 'Travels with your data'), change, note);

  api('/api/vault').then(vault => {
    change.disabled = !vault.exists;
    note.textContent = vault.exists
      ? `Every saved secret, ${secretPlaces().map(place => 'in ' + place).join(' and ')}, is encrypted again with the new one.`
      : `You have not created one yet: ${PRODUCT.name} asks for it when you first save a secret.`;
  }).catch(error => { note.textContent = error.message; });

  async function changePassphrase() {
    const box = () => h('input', { type: 'password', autocomplete: 'off' });
    const current = box(), next = box(), again = box();
    const error = h('div', { class: 'error-text', role: 'alert' });
    const ok = h('button', { class: 'btn primary', value: 'ok' }, 'Change');
    const form = h('form', { method: 'dialog' },
      h('h3', {}, 'Change the master password'),
      h('p', { class: 'muted small' }, 'At least 10 characters. It is not stored anywhere. If you forget it, what it protects cannot be recovered. Files you exported keep their own sharing password.'),
      passwordBox('Current password', current),
      passwordBox('New password', next),
      passwordBox('Type the new one again', again),
      error,
      h('div', { class: 'buttons' }, ok, h('button', { class: 'btn', value: 'cancel' }, 'Cancel')));
    const dialog = h('dialog', {}, form);
    dialog.dataset.noGuard = '1';
    form.addEventListener('submit', async event => {
      if (event.submitter?.value === 'cancel') return;
      event.preventDefault();
      if (ok.disabled) return;
      if (next.value !== again.value) { error.textContent = 'The two new passwords do not match.'; return; }
      ok.disabled = true;
      error.textContent = '';
      try {
        const { secrets, unreadable } = await api('/api/vault/change', { current: current.value, passphrase: next.value });
        dialog.close('ok');
        showToast(`Password changed: ${secrets} secret${secrets === 1 ? '' : 's'} encrypted again.` + (unreadable ? ` ${unreadable} could not be read before and were left as they were.` : ''), { ms: 10000 });
      } catch (failure) { error.textContent = failure.message; }
      finally { ok.disabled = false; }
    });
    document.body.append(dialog);
    await openDialog(dialog);
    dialog.remove();
  }

  // ---- unused tags
  const find = h('button', { type: 'button', class: 'btn small', onclick: () => removeUnusedTags() }, 'Find unused tags…');
  const tagsSection = h('section', { class: 'card', id: 'group-tags' }, h('h2', {}, 'Tags'),
    h('div', { class: 'setting setting-action' }, h('b', {}, 'Unused tags'), h('span', { class: 'setting-where' }, 'Travels with your data'), find,
      h('p', { class: 'muted small' }, `Tags that no ${nounList(featureParts('search').filter(k => k.tags !== false).map(k => k.noun)).slice(2)} carries any more. Removing them only tidies the suggestions.`)));

  async function removeUnusedTags() {
    try {
      const unused = await api('/api/tags/unused');
      if (!unused.length) { showToast('No unused tags.'); return; }
      const boxes = unused.map(name => h('input', { type: 'checkbox', checked: true, value: name }));
      const dialog = h('dialog', {}, h('form', { method: 'dialog' },
        h('h3', {}, 'Remove unused tags'),
        h('div', { class: 'tag-cleanup' }, boxes.map(box => h('label', { class: 'check' }, box, box.value))),
        h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, 'Remove'), h('button', { class: 'btn', value: 'cancel' }, 'Cancel'))));
      dialog.dataset.noGuard = '1';
      document.body.append(dialog);
      const answer = await openDialog(dialog);
      dialog.remove();
      const names = boxes.filter(box => box.checked).map(box => box.value);
      if (answer !== 'ok' || !names.length) return;
      const { removed } = await api('/api/tags/remove-unused', { names });
      showToast(`Removed ${removed} tag${removed === 1 ? '' : 's'}.`);
    } catch (error) { await showError(error.message); }
  }

  // ---- deleted items
  const emptyButton = h('button', { type: 'button', class: 'btn small', onclick: () => emptyDeleted() }, 'Empty deleted items…');
  const deletedSection = h('section', { class: 'card', id: 'group-deleted-items' }, h('h2', {}, 'Deleted items'),
    h('div', { class: 'setting setting-action' }, h('b', {}, 'Recycle bin'), h('span', { class: 'setting-where' }, 'Travels with your data'), emptyButton,
      h('p', { class: 'muted small' }, 'What you delete is kept in the “_deleted” folder of your data folder, so it can be brought back. Here you remove it for good.')));

  async function emptyDeleted() {
    try {
      const groups = await api('/api/deleted');
      if (!groups.length) { showToast('Nothing is waiting: there are no deleted items.'); return; }
      const boxes = groups.map(group => h('input', { type: 'checkbox', value: group.kind }));
      const ok = h('button', { class: 'btn danger', value: 'ok', disabled: true }, 'Delete for good');
      const dialog = h('dialog', {}, h('form', { method: 'dialog' },
        h('h3', {}, 'Empty deleted items'),
        h('p', { class: 'muted small' }, 'Choose what to remove. This cannot be undone.'),
        h('div', { class: 'tag-cleanup' }, groups.map((group, i) => h('div', {},          // the names stand beside the tick's label: looking at them ticks nothing
          h('label', { class: 'check' }, boxes[i], h('b', {}, `${group.label} (${group.names.length})`)),
          shortList('', group.names)))),
        h('div', { class: 'buttons' }, ok, h('button', { class: 'btn', value: 'cancel' }, 'Cancel'))));
      dialog.dataset.noGuard = '1';
      dialog.addEventListener('change', () => { ok.disabled = !boxes.some(box => box.checked); });
      document.body.append(dialog);
      const answer = await openDialog(dialog);
      dialog.remove();
      const kinds = boxes.filter(box => box.checked).map(box => box.value);
      if (answer !== 'ok' || !kinds.length) return;
      const { removed } = await api('/api/deleted/empty', { kinds });
      showToast(`Removed ${removed} deleted item${removed === 1 ? '' : 's'} for good.`);
    } catch (error) { await showError(error.message); }
  }

  // ---- desktop shortcut
  const makeShortcut = h('button', { type: 'button', class: 'btn small', onclick: () => createShortcut() }, 'Create desktop shortcut…');
  const removeShortcut = h('button', { type: 'button', class: 'btn small', hidden: true, onclick: () => dropShortcut() }, 'Remove it');
  const shortcutNote = h('p', { class: 'muted small' }, `An icon on your desktop that opens ${PRODUCT.name}, starting it first when it is not running.`);
  const frontHint = h('p', { class: 'muted small', hidden: true }, 'A window that is already open comes to the front. Otherwise the installed app is opened, or else a new browser window.');
  const pinHint = h('p', { class: 'muted small', hidden: true }, 'To pin it to the taskbar: right-click the desktop icon, choose “Show more options”, then “Pin to taskbar”.');
  const moveHint = h('p', { class: 'warn-text', hidden: true });
  const shortcutState = h('p', { class: 'small', id: 'shortcut-state', role: 'status' });
  const shortcutRow = h('div', { class: 'setting setting-action' }, h('b', {}, 'Desktop shortcut'), h('span', { class: 'setting-where' }, 'This computer'),
    h('span', { class: 'setting-buttons' }, makeShortcut, removeShortcut), moveHint, shortcutState, shortcutNote, frontHint, pinHint);
  let shortcut = { exists: false, key: '', keysWork: false };
  const readShortcut = async () => {
    shortcut = await api('/api/shortcut');
    removeShortcut.hidden = !shortcut.exists;
    pinHint.hidden = frontHint.hidden = !shortcut.keysWork;          // Windows
    moveHint.hidden = !shortcut.inDownloads;
    moveHint.textContent = `${PRODUCT.name} is running from your Downloads folder, which people often clear out. Stop it, move its folder to ${shortcut.moveTo}, start it there, then make the desktop icon again.`;
    makeShortcut.textContent = shortcut.exists ? 'Change shortcut…' : 'Create desktop shortcut…';
    const keys = shortcut.key ? `Keyboard shortcut: Ctrl+Alt+${shortcut.key}` : shortcut.keysWork ? 'No keyboard shortcut.' : '';
    shortcutState.textContent = shortcut.exists ? `✔ On your desktop. ${keys}` : '';
  };
  readShortcut().catch(error => { shortcutNote.textContent = error.message; });

  async function createShortcut() {
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const current = shortcut.exists ? shortcut.key : 'D';
    const keys = h('select', {}, h('option', { value: '' }, 'None'), letters.map(l => h('option', { value: l, selected: l === current }, `Ctrl+Alt+${l}`)));
    const dialog = h('dialog', {}, h('form', { method: 'dialog' },
      h('h3', {}, 'Desktop shortcut'),
      shortcut.keysWork
        ? [h('label', {}, 'Keyboard shortcut to open it from anywhere', keys),
          h('p', { class: 'muted small' }, 'Windows runs it from any program. If another program already uses those keys, choose another letter.')]
        : h('p', { class: 'muted small' }, 'A keyboard shortcut for it is set in your computer’s own keyboard settings.'),
      h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, shortcut.exists ? 'Update' : 'Create'), h('button', { class: 'btn', value: 'cancel' }, 'Cancel'))));
    dialog.dataset.noGuard = '1';
    document.body.append(dialog);
    const answer = await openDialog(dialog);
    dialog.remove();
    if (answer !== 'ok') return;
    try {
      await api('/api/shortcut', { key: shortcut.keysWork ? keys.value : '' });
      await readShortcut();
      showToast('The shortcut is on your desktop.');
    } catch (error) { await showError(error.message); }
  }

  async function dropShortcut() {
    try {
      await api('/api/shortcut/remove', {});
      await readShortcut();
      showToast('The shortcut was removed.');
    } catch (error) { await showError(error.message); }
  }

  return { passphraseRow, tagsSection, deletedSection, shortcutRow };
}
