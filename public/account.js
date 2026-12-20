'use strict';
window.osukDashboard = async ({email, params, api, pack, titles}) => {
  const $ = selector => document.querySelector(selector);
  const profileNote = $('#profile-note'), orderNote = $('#order-note');
  const dialog = $('#profile-dialog'), form = $('#edit-form'), fields = $('#edit-fields');
  const submit = form.querySelector('[type=submit]'), message = form.querySelector('[role=status]');
  const photo = $('#avatar-photo'), initials = $('#initials');
  const reload = $('#reload'), more = $('#more'), owned = $('#owned'), save = $('#save');
  let profile = {email, name:'', photo:'', createdAt:null};
  let editing, pendingPhoto, busy = false;
  let history = false, loading = false, orders = [], gifts = [];
  const actions = {
    name:['Alterar nome','setName'], photo:['Alterar foto','setPhoto'],
    email:['Alterar e-mail','changeEmail'], password:['Alterar senha','changePassword'],
    delete:['Excluir conta','deleteAccount']
  };

  function updateProfile(data) {
    profile = {...profile, ...data};
    const name = profile.name || profile.email.split('@')[0];
    $('#profile-name').textContent = name;
    $('#member-address').textContent = profile.email;
    const date = $('#member-date');
    date.hidden = !profile.createdAt;
    if (profile.createdAt) date.textContent = 'Conta criada em ' + new Date(profile.createdAt).toLocaleDateString('pt-BR',{dateStyle:'long'});
    initials.textContent = name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('pt-BR');
    initials.hidden = !!profile.photo;
    photo.hidden = !profile.photo;
    if (profile.photo) photo.src = profile.photo;
    else photo.removeAttribute('src');
  }

  function leave() {
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (/^osuk-(delivery-access|previous-purchase-accesses|pix-attempt-)/.test(key)) sessionStorage.removeItem(key);
      }
    } catch {}
    location.replace('conta.html?entrar=1');
  }
  $('#logout').onclick = async e=>{
    const button = e.currentTarget;
    button.disabled = true;
    try { await api('logout'); leave(); }
    catch (error) {profileNote.textContent = error.message; button.disabled = false;}
  };

  // Convert a local image into a small metadata-free square. Only the JPEG is sent.
  async function avatar(file) {
    if (!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 8*1024*1024)
      throw Error('Use uma imagem JPG, PNG ou WebP de até 8 MB.');
    const image = await createImageBitmap(file).catch(()=>null);
    if (!image) throw Error('Não foi possível abrir essa imagem. Escolha outra foto.');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    try {
      const ctx = canvas.getContext('2d');
      const side = Math.min(image.width,image.height);
      ctx.fillStyle = '#241636';
      ctx.fillRect(0,0,192,192);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,192,192);
      for (const quality of [.88,.72,.54]) {
        const jpeg = canvas.toDataURL('image/jpeg',quality);
        if (jpeg.length <= 60000 && jpeg.startsWith('data:image/jpeg;base64,')) return jpeg;
      }
      throw Error('Não foi possível reduzir essa imagem. Escolha outra foto.');
    } finally { image.close(); }
  }

  function setupPhoto(){
    const image = $('.edit-photo img'), fallback = $('.edit-photo span');
    const upload = form.elements.photo, remove = $('#remove-photo');
    function preview(value) {
      pendingPhoto = value;
      message.textContent = '';
      remove.hidden = !value;
      image.hidden = !value;
      if (value) image.src = value;
      else image.removeAttribute('src');
      fallback.hidden = !!value;
      fallback.textContent = initials.textContent;
      submit.disabled = value === profile.photo;
    }
    preview(profile.photo);
    remove.onclick = ()=>{upload.value='';preview('');};
    upload.onchange = async ()=>{
      const file = upload.files[0];
      if (!file) return;
      upload.disabled = remove.disabled = submit.disabled = true;
      try {
        const result = await avatar(file);
        if (image.isConnected) preview(result);
      } catch (error) {
        if (image.isConnected) {
          upload.value = '';
          preview(profile.photo);
          message.textContent = error.message;
        }
      } finally {upload.disabled = remove.disabled = false;}
    };
  }

  function openEditor(type) {
    editing = type;
    const clone = id => $('#edit-'+id).content.cloneNode(true);
    fields.replaceChildren(clone(type));
    if (type==='password') fields.prepend(clone('current'));
    if (type==='email' || type==='delete') fields.append(clone('current'));
    if (type==='name') form.elements.namedItem('name').value = profile.name;
    if (type==='email') form.elements.email.value = profile.email;
    message.textContent = profileNote.textContent = '';
    $('#edit-heading').textContent = actions[type][0];
    submit.classList.toggle('danger',type==='delete');
    submit.textContent = type==='delete'?'Excluir conta':'Salvar';
    submit.disabled = false;
    if (type==='photo') setupPhoto();
    dialog.showModal();
    fields.querySelector('input').focus({preventScroll:true});
  }
  document.querySelectorAll('#library [data-edit]').forEach(button=>{
    button.onclick = ()=>openEditor(button.dataset.edit);
  });
  $('#edit-cancel').onclick = $('#edit-close').onclick = ()=>{if (!busy) dialog.close();};
  dialog.oncancel = e=>{if (busy) e.preventDefault();};
  dialog.onclose = ()=>{fields.replaceChildren();pendingPhoto = undefined;};
  form.onsubmit = async e=>{
    e.preventDefault();
    if (busy || submit.disabled) return;
    const values = Object.fromEntries(new FormData(form));
    if (editing==='photo') values.photo = pendingPhoto;
    if (editing==='name') values.name = values.name.trim();
    if (editing==='password') {
      if (values.newPassword !== values.repeat) {message.textContent = 'As senhas não coincidem.';return;}
      delete values.repeat;
    }
    busy = submit.disabled = $('#edit-cancel').disabled = $('#edit-close').disabled = true;
    message.textContent = 'Aguarde…';
    try {
      const data = await api(actions[editing][1],values);
      if (editing==='delete') {leave();return;}
      updateProfile(data);
      profileNote.textContent = ({name:'Nome atualizado.',photo:values.photo?'Foto atualizada.':'Foto removida.',email:'E-mail atualizado.',password:'Senha atualizada.'})[editing];
      dialog.close();
    } catch (error) {message.textContent = error.message;}
    finally {busy = submit.disabled = $('#edit-cancel').disabled = $('#edit-close').disabled = false;}
  };

  const states = {
    pending:'Aguardando Pix', approved:'Pagamento aprovado', refunded:'Reembolsado',
    cancelled:'Cancelado', rejected:'Recusado', expired:'Expirado', disputed:'Em disputa', unavailable:'Consulta indisponível'
  };
  const element = (tag, text, cls)=>{
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  function emblem(id) {
    const frame = element('span',null,'pack-emblem '+id);
    const img = element('img');
    img.src = 'assets/pack-'+id+'.webp';
    img.width = img.height = 58;
    img.alt = '';
    frame.append(img);
    return frame;
  }
  function orderCard(row) {
    const card = element('article'), details = element('div');
    const approved = row.status==='approved';
    const date = new Date(row.date).toLocaleDateString('pt-BR',{dateStyle:'medium'});
    details.append(element('h3',titles[row.pack]),element('p',date+' · '+(states[row.status]||'Em análise')));
    card.append(emblem(row.pack),details);
    if (approved) {
      const go = element('button','Acessar pack →','account-btn account-primary');
      go.onclick = async ()=>{
        go.disabled = true;
        try {
          const result = await api('access',{id:row.id});
          location.href = 'entrega.html?pack='+encodeURIComponent(result.pack)+'#acesso='+encodeURIComponent(result.accessToken);
        } catch (error) {orderNote.textContent = error.message;go.disabled = false;}
      };
      card.append(go);
    }
    return card;
  }
  function giftCard(gift) {
    const card = element('article'), details = element('div');
    details.append(element('h3',titles[gift.pack]),element('p','Cortesia da OSUK'));
    card.append(emblem(gift.pack),details);
    for (const [label,url,style] of [
      ['Assistir tutorial',gift.tutorialUrl,'account-btn'],
      ['Baixar pack',gift.downloadUrl,'account-btn account-primary']
    ]) {
      const link = element('a',label,style);
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label',label+' · '+titles[gift.pack]);
      card.append(link);
    }
    return card;
  }
  function renderOrders() {
    $('#my-packs').setAttribute('aria-pressed',String(!history));
    $('#history').setAttribute('aria-pressed',String(history));
    const rows = history ? orders : orders.filter(order=>order.status==='approved');
    const complimentary = history ? [] : gifts.map(giftCard);
    owned.replaceChildren(...complimentary,...rows.map(orderCard));
    if (owned.childElementCount) return;
    const area = element('div',null,'shelf-empty'), art = element('div'), description = element('div');
    art.append(...['completo','ultra','valorant'].map(emblem));
    const heading = orders.length ? 'Nenhum pack liberado nesta lista' : (history?'Nenhum pedido vinculado':'Sua biblioteca está vazia');
    const info = orders.length ?
      'Confira o status das compras no histórico.' : 'Use o e-mail desta conta na compra. Após a aprovação, o download e o tutorial ficam aqui.';
    description.append(element('h3',heading),element('p',info));
    area.append(art,description);
    owned.append(area);
  }
  async function list(append=false) {
    if (loading) return;
    loading = reload.disabled = more.disabled = true;
    owned.setAttribute('aria-busy','true');
    if (!orders.length) owned.replaceChildren(element('p','Consultando pedidos…'));
    try {
      const result = await api('library',{offset:append?orders.length:0});
      gifts = result.gifts || [];
      orders = append ? [...orders,...result.orders] : result.orders;
      more.hidden = !result.more;
      renderOrders();
    } catch (error) {
      gifts = [];
      owned.replaceChildren();
      orderNote.textContent = error.message;
    } finally {
      loading = reload.disabled = more.disabled = false;
      owned.removeAttribute('aria-busy');
    }
  }
  $('#my-packs').onclick = ()=>{history=false;if (!loading) renderOrders();};
  $('#history').onclick = ()=>{history=true;if (!loading) renderOrders();};
  reload.onclick = ()=>{orderNote.textContent='';list();};
  more.onclick = ()=>list(true);
  if (pack && !params.has('salvar')) {
    $('#continue').textContent = 'Continuar com '+titles[pack]+' →';
    $('#continue').href = 'pagamento.html?pack='+pack;
  }
  let receipt;
  try { receipt = sessionStorage.getItem('osuk-delivery-access'); } catch {}
  updateProfile({email});
  const edits = document.querySelectorAll('#library [data-edit]');
  edits.forEach(btn=>btn.disabled=true);
  const profileLoad = api('profile').then(updateProfile)
    .catch(error=>{profileNote.textContent=error.message;})
    .finally(()=>edits.forEach(btn=>btn.disabled=false));
  if (receipt?.startsWith('osukt1_')) {
    save.hidden = false;
    save.onclick = async ()=>{
      save.disabled = true;
      try {
        await api('save',{},receipt);
        orderNote.textContent = 'Pedido vinculado.';
        save.hidden = true;
        await list();
      } catch (error) {orderNote.textContent = error.message;save.disabled = false;}
    };
    if (params.has('salvar')) {
      await save.onclick();
      if (save.hidden) return profileLoad;
    }
  }
  await Promise.all([list(),profileLoad]);
};
