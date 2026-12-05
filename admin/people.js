// People (admin/people.html, admins only), through the atlas-users Edge Function: usernames and temporary passwords,
// no emails. Moved here from the old dashboard; the calls and messages are the same.
Admin.people = (() => {
  const { $, esc, icons, when, ROLES, ROLE_WORD } = Admin;
  let G = null, people = [];
  const pmsg = (text, kind) => Admin.inline($('peopleMsg'), text, kind);
  const nameOf = p => p.username || Atlas.shownName(p.email) || p.user_id;
  // 14 characters, no look-alikes (0 O 1 l I), from the browser's secure random source
  function tempPassword(){
    const A = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', v = new Uint32Array(14);
    crypto.getRandomValues(v); return Array.from(v, x => A[x % A.length]).join('');
  }
  // the temporary password is shown once, here, to hand over in person
  function showTemp(who, pw){
    $('tempWho').textContent = who; $('tempPw').textContent = pw; $('tempBox').classList.remove('hidden');
  }
  async function copy(text, btn){
    const html = btn.innerHTML;
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; }
    catch (e) { btn.textContent = 'Select and copy it by hand'; }
    setTimeout(() => { btn.innerHTML = html; icons(); }, 1500);
  }
  function render(){
    const me = G.profile.user_id;
    $('peopleRows').innerHTML = people.map(p => `<tr data-id="${esc(p.user_id)}">
      <td><b>${esc(nameOf(p))}</b>${p.user_id === me ? ' <span class="note">(you)</span>' : ''}
        ${p.username ? '' : '<div class="note">email account</div>'}</td>
      <td>${esc(p.display_name || '')}</td>
      <td><select data-act="role" aria-label="Role for ${esc(nameOf(p))}">${ROLES.map(v => `<option value="${v}"${v === p.role ? ' selected' : ''}>${ROLE_WORD[v]}</option>`).join('')}</select></td>
      <td>${p.last_sign_in_at ? when(p.last_sign_in_at) : '<span class="empty">never</span>'}
        ${p.must_change_password ? '<div class="note">still on a temporary password</div>' : ''}</td>
      <td class="actions"><button class="btn sm" data-act="reset"><i data-lucide="key-round"></i>Reset password</button>
        ${p.user_id === me ? '' : '<button class="btn sm danger" data-act="remove"><i data-lucide="user-x"></i>Remove</button>'}</td></tr>`).join('')
      || '<tr><td colspan="5" class="empty">Nobody yet.</td></tr>';
    const on = (act, ev, fn) => $('peopleRows').querySelectorAll(`[data-act="${act}"]`).forEach(el => el[ev] = () => fn(el.closest('tr').dataset.id, el));
    on('role', 'onchange', (id, el) => setRole(id, el.value));
    on('reset', 'onclick', resetPassword);
    on('remove', 'onclick', removePerson);
    icons();
  }
  const person = id => people.find(p => p.user_id === id) || { user_id: id };
  async function setRole(id, role){
    const who = nameOf(person(id));
    pmsg(`Changing ${who} to ${role}...`, '');
    try { await Atlas.manageUsers('set_role', { user_id: id, role }); pmsg(`${who} is now ${role}.`, 'ok'); }
    catch (e) { pmsg(`Could not change the role of ${who}: ${e.message}`, 'err'); }
    await load();
  }
  async function resetPassword(id){
    const who = nameOf(person(id));
    if (!confirm(`Give ${who} a new temporary password? Their old password stops working now, and they choose their own the next time they sign in.`)) return;
    const pw = tempPassword();
    pmsg(`Resetting the password for ${who}...`, '');
    try {
      await Atlas.manageUsers('reset_password', { user_id: id, temp_password: pw });
      showTemp(who, pw); pmsg(`New temporary password for ${who} is below.`, 'ok'); await load();
    } catch (e) { pmsg(`Could not reset the password for ${who}: ${e.message}`, 'err'); }
  }
  async function removePerson(id){
    const p = person(id), who = nameOf(p);
    const extra = p.username ? 'Their sign-in is deleted too.' : 'Their sign-in stays (it is an email account); they just lose access here.';
    if (!confirm(`Remove ${who} from the atlas? ${extra}`)) return;
    try {
      await Atlas.manageUsers('remove', { user_id: id });
      pmsg(`Removed ${who}.`, 'ok'); await load();
    } catch (e) { pmsg(`Could not remove ${who}: ${e.message}`, 'err'); }
  }
  async function addPerson(e){
    e.preventDefault();
    const username = $('addUser').value.trim().toLowerCase(), display_name = $('addName').value.trim(), role = $('addRole').value;
    const pw = $('addPw').value;
    if (!/^[a-z0-9][a-z0-9._-]{1,31}$/.test(username)) {
      pmsg('A username is 2 to 32 characters: lowercase letters, digits, dots, dashes or underscores, starting with a letter or digit.', 'err'); return;
    }
    if (pw.length < 10) { pmsg('The temporary password needs at least 10 characters. Press Generate for one.', 'err'); return; }
    const btn = $('addBtn'); btn.disabled = true; pmsg(`Adding ${username}...`, '');
    try {
      await Atlas.manageUsers('create', { username, display_name, role, temp_password: pw });
      $('addForm').reset(); showTemp(username, pw);
      pmsg(`Added ${username} as ${role}. Their temporary password is below.`, 'ok'); await load();
    } catch (x) { pmsg(`Could not add ${username}: ${x.message}`, 'err'); }
    finally { btn.disabled = false; }
  }
  async function load(){
    try { people = (await Atlas.manageUsers('list')).people || []; render(); }
    catch (e) { pmsg('Could not list people: ' + e.message, 'err'); }
  }
  async function start(){
    G = await Admin.gate(); if (!G) return;
    if (G.profile.role !== 'admin') { Admin.say('Only admins manage people. Ask Thirth or Caleb if someone needs an account.', 'warn'); return; }
    $('people').classList.remove('hidden'); $('addOpen').classList.remove('hidden');
    $('addOpen').onclick = () => { $('addUser').focus(); $('addCard').scrollIntoView({ block: 'nearest' }); };
    $('addForm').onsubmit = addPerson;
    $('genPw').onclick = () => { $('addPw').value = tempPassword(); };
    $('copyAddPw').onclick = e => { if ($('addPw').value) copy($('addPw').value, e.currentTarget); };
    $('copyTemp').onclick = e => copy($('tempPw').textContent, e.currentTarget);
    $('tempDone').onclick = () => { $('tempBox').classList.add('hidden'); $('tempPw').textContent = ''; };
    await load();
  }
  return { start };
})();
