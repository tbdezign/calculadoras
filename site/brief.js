/* TBDezign brand questionnaire popup (Custom Logo Design / Starter Brand Kit).
 * Used by the Design Services page (adds the product to the cart with the brief) and by the workwear page
 * ("Create a logo for me": saves the brief and hands its ref back to the order).
 *   TBDBrief.open({ product: 'logo'|'kit', mode: 'cart'|'inline', ref, onDone(ref) })
 *   Any element with data-brief-open="logo" or "kit" opens it. A page opened with ?brief=<ref> picks up a saved brief.
 * Answers go to the brand-brief function (Supabase), which emails the studio and the customer. */
(function () {
  if (window.TBDBrief) return;
  var API = 'https://fipimpagtmdhuznclqdn.supabase.co/functions/v1/brand-brief';
  var VARIANT = { logo: 68698147618947, kit: 68698147651715 };

  // ── copy: English is the default; Portuguese and Spanish written for people, not translated word by word
  var T = {
    en: {
      badge: { logo: 'Logo design brief', kit: 'Starter Brand Kit brief' }, title: 'Your brand starts', em: 'right here.',
      sub: { logo: 'A few questions so we design a logo you’ll love. About 5 minutes.', kit: 'A few questions for your logo and business cards. About 5 minutes.' },
      step: 'Step', of: 'of', done: 'Done', names: { contact: 'Contact', logo: 'About your logo', style: 'Style', refs: 'References', card: 'Business cards' },
      req: 'Required', opt: 'Optional', rec: 'Recommended', upTo5: 'Pick up to 5',
      who: 'Who are we designing for?', whoSub: 'We’ll send your concepts and updates here.', first: 'First name', last: 'Last name', email: 'Email address', phone: 'WhatsApp / Phone (optional)', phoneSub: 'Adding WhatsApp lets us send you previews faster.',
      nameQ: 'What name goes on your logo?', name: 'Business name', tagline: 'Tagline (optional), e.g. Quality First',
      aboutQ: 'What does your business do, and who are your customers?', about: 'e.g. I run a hair salon in Miami serving women 25–45 who want a luxury experience.',
      usesQ: 'Where will you use this logo?', uses: ['Business cards', 'Social media', 'Website', 'Signs / banners', 'Uniforms / apparel', 'Vehicle', 'Packaging'],
      wordsQ: 'Words that describe your brand', words: ['Modern', 'Classic', 'Elegant', 'Playful', 'Bold', 'Minimal', 'Luxurious', 'Friendly', 'Professional', 'Sporty', 'Feminine', 'Masculine', 'Colorful'],
      colorsQ: 'Colors that feel right', colors: ['Blue', 'Teal', 'Green', 'Yellow', 'Orange', 'Red', 'Pink', 'Purple', 'Black', 'Surprise me'],
      fontQ: 'Font style', fonts: ['Serif · classic', 'Sans-serif · modern', 'Script · elegant', 'Not sure · you decide'],
      refsQ: 'Share 2–3 logos you like', refsSub: 'Any industry is fine. Visual references cut revision time in half.', refs: 'Brand names, links, or what you like about them',
      upload: 'Upload images (screenshots, a sketch, your old logo)', notesQ: 'Anything else we should know?', notes: 'Specific requests, things to avoid, your deadline',
      cardIntro: '<b>Your 1,000 business cards.</b> We design them to match your new logo, and you approve a proof before they print.',
      cardQ: 'What goes on the card?', card: { Name: 'Name on the card', Title: 'Title (optional), e.g. Owner', Phone: 'Phone', Email: 'Email', Website: 'Website (optional)', Social: 'Instagram / social (optional)', Address: 'Address (optional)' },
      finish: 'Finish', finishes: ['Matte', 'Glossy'], sides: 'Sides', sideOpts: ['Front only', 'Front + back'],
      back: '← Back', next: 'Continue →', saveCart: { logo: 'Save & add Logo Design to cart →', kit: 'Save & add Brand Kit to cart →' }, saveInline: 'Save & continue →',
      short: 'Short on time?', later: 'Email me a link to finish later', sending: 'Saving…',
      fix: { first: 'Please add your first name.', email: 'Please add a valid email.', name: 'Please add the name for your logo.', about: 'Please tell us a little about your business.', words: 'Pick at least one word.', cardName: 'Please add the name for the card.' },
      laterDone: 'Check your email for the link.', laterSub: 'Your answers are saved. Pick up right where you left off whenever you’re ready.',
      saved: 'Got it. Your brief is saved.', savedSub: 'We also emailed you a copy.', toCart: 'Adding to your cart…', close: 'Close',
      err: 'Something went wrong saving your brief. Please try again, or message us on WhatsApp.', remove: 'Remove', maxImg: 'Up to 6 images, 10 MB each.'
    },
    pt: {
      badge: { logo: 'Briefing do logo', kit: 'Briefing do Starter Brand Kit' }, title: 'Sua marca começa', em: 'aqui.',
      sub: { logo: 'Algumas perguntas pra gente criar um logo que você vai amar. Leva uns 5 minutos.', kit: 'Algumas perguntas sobre o seu logo e o seu cartão de visita. Leva uns 5 minutos.' },
      step: 'Etapa', of: 'de', done: 'Pronto', names: { contact: 'Contato', logo: 'Sobre o logo', style: 'Estilo', refs: 'Referências', card: 'Cartão de visita' },
      req: 'Obrigatório', opt: 'Opcional', rec: 'Recomendado', upTo5: 'Escolha até 5',
      who: 'Pra quem é o logo?', whoSub: 'É por aqui que a gente te manda as propostas e as novidades.', first: 'Nome', last: 'Sobrenome', email: 'Email', phone: 'WhatsApp / Telefone (opcional)', phoneSub: 'Com o WhatsApp a gente consegue te mostrar as prévias mais rápido.',
      nameQ: 'Qual nome vai no logo?', name: 'Nome da empresa', tagline: 'Slogan (opcional), ex.: Qualidade em primeiro lugar',
      aboutQ: 'O que a sua empresa faz e quem são os seus clientes?', about: 'Ex.: Tenho um salão em Miami, pra mulheres de 25 a 45 anos que querem um atendimento de luxo.',
      usesQ: 'Onde você vai usar o logo?', uses: ['Cartão de visita', 'Redes sociais', 'Site', 'Placas / banners', 'Uniformes', 'Carro / van', 'Embalagens'],
      wordsQ: 'Palavras que combinam com a sua marca', words: ['Moderna', 'Clássica', 'Elegante', 'Divertida', 'Marcante', 'Minimalista', 'Sofisticada', 'Acolhedora', 'Profissional', 'Esportiva', 'Feminina', 'Masculina', 'Colorida'],
      colorsQ: 'Cores que têm a ver com você', colors: ['Azul', 'Azul-turquesa', 'Verde', 'Amarelo', 'Laranja', 'Vermelho', 'Rosa', 'Roxo', 'Preto', 'Me surpreenda'],
      fontQ: 'Tipo de letra', fonts: ['Serifada · clássica', 'Sem serifa · moderna', 'Cursiva · elegante', 'Não sei · vocês decidem'],
      refsQ: 'Mostre 2 ou 3 logos que você curte', refsSub: 'Pode ser de qualquer área. Ver referências ajuda a acertar mais rápido.', refs: 'Nomes de marcas, links, ou o que você gosta nelas',
      upload: 'Enviar imagens (prints, um rascunho, seu logo antigo)', notesQ: 'Tem mais alguma coisa que a gente precisa saber?', notes: 'Pedidos específicos, o que evitar, seu prazo',
      cardIntro: '<b>Seus 1.000 cartões de visita.</b> A gente cria o cartão combinando com o seu logo novo, e você aprova uma prova antes de imprimir.',
      cardQ: 'O que vai no cartão?', card: { Name: 'Nome no cartão', Title: 'Cargo (opcional), ex.: Proprietária', Phone: 'Telefone', Email: 'Email', Website: 'Site (opcional)', Social: 'Instagram / rede social (opcional)', Address: 'Endereço (opcional)' },
      finish: 'Acabamento', finishes: ['Fosco', 'Brilho'], sides: 'Impressão', sideOpts: ['Só frente', 'Frente e verso'],
      back: '← Voltar', next: 'Continuar →', saveCart: { logo: 'Salvar e adicionar ao carrinho →', kit: 'Salvar e adicionar ao carrinho →' }, saveInline: 'Salvar e continuar →',
      short: 'Sem tempo agora?', later: 'Me mande um link pra terminar depois', sending: 'Salvando…',
      fix: { first: 'Coloque o seu nome.', email: 'Coloque um email válido.', name: 'Coloque o nome que vai no logo.', about: 'Conte um pouquinho sobre a sua empresa.', words: 'Escolha pelo menos uma palavra.', cardName: 'Coloque o nome que vai no cartão.' },
      laterDone: 'Confira o seu email: o link está lá.', laterSub: 'Suas respostas ficaram salvas. É só continuar de onde parou quando puder.',
      saved: 'Pronto! Seu briefing foi salvo.', savedSub: 'A gente também te mandou uma cópia por email.', toCart: 'Adicionando ao carrinho…', close: 'Fechar',
      err: 'Não conseguimos salvar o seu briefing. Tente de novo ou chame a gente no WhatsApp.', remove: 'Remover', maxImg: 'Até 6 imagens, de até 10 MB cada.'
    },
    es: {
      badge: { logo: 'Brief del logo', kit: 'Brief del Starter Brand Kit' }, title: 'Tu marca empieza', em: 'aquí.',
      sub: { logo: 'Unas preguntas para diseñar un logo que te encante. Te toma unos 5 minutos.', kit: 'Unas preguntas sobre tu logo y tus tarjetas de presentación. Te toma unos 5 minutos.' },
      step: 'Paso', of: 'de', done: 'Listo', names: { contact: 'Contacto', logo: 'Sobre tu logo', style: 'Estilo', refs: 'Referencias', card: 'Tarjetas' },
      req: 'Obligatorio', opt: 'Opcional', rec: 'Recomendado', upTo5: 'Elige hasta 5',
      who: '¿Para quién es el logo?', whoSub: 'Aquí te enviamos las propuestas y las novedades.', first: 'Nombre', last: 'Apellido', email: 'Correo electrónico', phone: 'WhatsApp / Teléfono (opcional)', phoneSub: 'Con tu WhatsApp te podemos mostrar los avances más rápido.',
      nameQ: '¿Qué nombre va en tu logo?', name: 'Nombre del negocio', tagline: 'Eslogan (opcional), ej.: Calidad ante todo',
      aboutQ: '¿A qué se dedica tu negocio y quiénes son tus clientes?', about: 'Ej.: Tengo un salón de belleza en Miami para mujeres de 25 a 45 años que buscan una experiencia de lujo.',
      usesQ: '¿Dónde vas a usar tu logo?', uses: ['Tarjetas de presentación', 'Redes sociales', 'Sitio web', 'Letreros / banners', 'Uniformes', 'Vehículo', 'Empaques'],
      wordsQ: 'Palabras que describen tu marca', words: ['Moderna', 'Clásica', 'Elegante', 'Divertida', 'Audaz', 'Minimalista', 'Lujosa', 'Cercana', 'Profesional', 'Deportiva', 'Femenina', 'Masculina', 'Colorida'],
      colorsQ: 'Colores que van contigo', colors: ['Azul', 'Turquesa', 'Verde', 'Amarillo', 'Naranja', 'Rojo', 'Rosa', 'Morado', 'Negro', 'Sorpréndeme'],
      fontQ: 'Tipo de letra', fonts: ['Con serifa · clásica', 'Sin serifa · moderna', 'Manuscrita · elegante', 'No sé · ustedes deciden'],
      refsQ: 'Comparte 2 o 3 logos que te gusten', refsSub: 'De cualquier rubro. Las referencias visuales ayudan a acertar más rápido.', refs: 'Nombres de marcas, enlaces o lo que te gusta de ellas',
      upload: 'Subir imágenes (capturas, un boceto, tu logo anterior)', notesQ: '¿Algo más que debamos saber?', notes: 'Pedidos específicos, qué evitar, tu fecha límite',
      cardIntro: '<b>Tus 1,000 tarjetas de presentación.</b> Las diseñamos a juego con tu nuevo logo, y apruebas una prueba antes de imprimir.',
      cardQ: '¿Qué va en la tarjeta?', card: { Name: 'Nombre en la tarjeta', Title: 'Cargo (opcional), ej.: Dueña', Phone: 'Teléfono', Email: 'Correo', Website: 'Sitio web (opcional)', Social: 'Instagram / redes (opcional)', Address: 'Dirección (opcional)' },
      finish: 'Acabado', finishes: ['Mate', 'Brillante'], sides: 'Impresión', sideOpts: ['Solo frente', 'Frente y reverso'],
      back: '← Atrás', next: 'Continuar →', saveCart: { logo: 'Guardar y agregar al carrito →', kit: 'Guardar y agregar al carrito →' }, saveInline: 'Guardar y continuar →',
      short: '¿Poco tiempo?', later: 'Envíame un enlace para terminar después', sending: 'Guardando…',
      fix: { first: 'Escribe tu nombre.', email: 'Escribe un correo válido.', name: 'Escribe el nombre para tu logo.', about: 'Cuéntanos un poco sobre tu negocio.', words: 'Elige al menos una palabra.', cardName: 'Escribe el nombre para la tarjeta.' },
      laterDone: 'Revisa tu correo: ahí está el enlace.', laterSub: 'Tus respuestas quedaron guardadas. Sigue donde lo dejaste cuando puedas.',
      saved: '¡Listo! Tu brief quedó guardado.', savedSub: 'También te enviamos una copia por correo.', toCart: 'Agregando al carrito…', close: 'Cerrar',
      err: 'No pudimos guardar tu brief. Inténtalo de nuevo o escríbenos por WhatsApp.', remove: 'Quitar', maxImg: 'Hasta 6 imágenes, de 10 MB cada una.'
    }
  };
  // the answers are stored in English (the studio's language), whatever language the form was in
  var EN = T.en, DOTS = ['#2f6fd6', '#41a9cc', '#3f9b4f', '#e0b44a', '#ef7d32', '#d64545', '#e0558f', '#7b4fe0', '#111111', ''];
  var FONT_CSS = ["Georgia,'Times New Roman',serif", "'Montserrat',sans-serif", "'Brush Script MT','Segoe Script',cursive", "'Poppins',sans-serif"];

  var S = null;   // the open popup
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function css() {
    if (document.getElementById('tbb-css')) return;
    var st = document.createElement('style'); st.id = 'tbb-css';
    st.textContent = [
      '.tbb-bg{position:fixed;inset:0;z-index:99990;background:rgba(5,16,36,.62);overflow:auto;padding:28px 12px;box-sizing:border-box;font-family:Poppins,"Helvetica Neue",Arial,sans-serif;color:#051024;-webkit-text-size-adjust:100%}',
      '.tbb-box{max-width:760px;margin:0 auto;background:#fff;border-radius:18px;box-shadow:0 20px 60px rgba(5,16,36,.35);overflow:hidden;text-align:left}',
      '.tbb-box *{box-sizing:border-box}.tbb-box button{font-family:inherit;cursor:pointer}',
      '.tbb-top{background:#071022;color:#fff;padding:20px 24px 18px}',
      '.tbb-row{display:flex;justify-content:space-between;align-items:center;gap:10px}',
      '.tbb-badge{display:inline-block;font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#4f7a1f;background:#eef6e2;border-radius:999px;padding:5px 12px}',
      '.tbb-lang{display:flex;border:1px solid rgba(255,255,255,.25);border-radius:8px;overflow:hidden}.tbb-lang button{border:0;padding:5px 10px;background:transparent;color:#c9d1da;font-size:12px;font-weight:600}.tbb-lang button.on{background:#91bc4d;color:#071022}',
      '.tbb-x{width:34px;height:34px;border-radius:50%;border:0;background:rgba(255,255,255,.12);color:#fff;font-size:20px;line-height:1}',
      '.tbb-h{font-family:Montserrat,Arial,sans-serif;font-weight:700;font-size:24px;margin-top:12px;color:#fff}.tbb-h i{font-weight:600;color:#41a9cc}',
      '.tbb-sub{font-size:13.5px;color:#c9d1da;margin-top:4px}',
      '.tbb-prog{display:flex;align-items:center;gap:12px;margin-top:14px}.tbb-track{flex:1;height:5px;border-radius:99px;background:rgba(255,255,255,.15);overflow:hidden}.tbb-fill{height:100%;border-radius:99px;background:#91bc4d;transition:width .3s}.tbb-steplab{font-size:12px;font-weight:600;color:#91bc4d;white-space:nowrap}',
      '.tbb-body{padding:22px 24px;display:flex;flex-direction:column;gap:22px;min-height:380px}',
      '.tbb-q{display:flex;flex-direction:column;gap:10px}.tbb-qh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.tbb-qh b{font-size:16px}',
      '.tbb-tag{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;border-radius:999px;padding:3px 10px;border:1px solid}',
      '.tbb-tag.req{color:#4f7a1f;background:#eef6e2;border-color:#d6e9bd}.tbb-tag.opt{color:#6b7280;background:#f3f4f6;border-color:#e3e7ec}.tbb-tag.rec{color:#0c4a63;background:#eaf5fa;border-color:#cfe3ec}',
      '.tbb-hint{font-size:13px;color:#4b5563}.tbb-hint.i{font-style:italic}',
      '.tbb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}',
      '.tbb-in{font:inherit;font-size:16px;padding:12px 14px;border:1.5px solid #d6dbe1;border-radius:10px;color:#051024;width:100%;min-width:0;background:#fff}.tbb-in:focus{outline:none;border-color:#1a7698}textarea.tbb-in{resize:vertical;min-height:90px}',
      '.tbb-in.bad{border-color:#d64545}',
      '.tbb-chips{display:flex;flex-wrap:wrap;gap:8px}.tbb-chip{padding:9px 15px;border-radius:999px;font-size:14px;border:1.5px solid #d6dbe1;background:#fff;color:#051024;display:inline-flex;align-items:center;gap:8px}.tbb-chip.on{border-color:#1a7698;background:#eaf5fa;font-weight:600}.tbb-chip i{width:12px;height:12px;border-radius:50%;display:inline-block}',
      '.tbb-fonts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}.tbb-font{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 8px;border-radius:12px;border:1.5px solid #d6dbe1;background:#fff;color:#051024}.tbb-font.on{border-color:#1a7698;background:#eaf5fa}.tbb-font span{font-size:28px;line-height:1.1;font-weight:600}.tbb-font small{font-size:12px;color:#4b5563}',
      '.tbb-up{display:flex;align-items:center;justify-content:center;gap:8px;padding:16px;border-radius:12px;border:1.5px dashed #c9d1da;background:#fafbfc;color:#1a7698;font-weight:600;font-size:14px;cursor:pointer;text-align:center}',
      '.tbb-imgs{display:flex;flex-wrap:wrap;gap:8px}.tbb-img{position:relative;width:76px;height:76px;border-radius:10px;border:1px solid #e3e7ec;background:#f7f8f9 center/cover no-repeat;display:flex;align-items:flex-end;justify-content:center;font-size:10px;color:#4b5563;overflow:hidden}.tbb-img button{position:absolute;top:3px;right:3px;width:22px;height:22px;border-radius:50%;border:0;background:rgba(5,16,36,.75);color:#fff;font-size:14px;line-height:1}',
      '.tbb-note{padding:12px 14px;border-radius:12px;background:#f3f9fc;border:1.5px solid #cfe3ec;font-size:13.5px;line-height:1.5}',
      '.tbb-err{font-size:13px;color:#a12b2b;background:#fdecec;border-radius:8px;padding:8px 12px}',
      '.tbb-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 24px;border-top:1px solid #eef0f2;flex-wrap:wrap}',
      '.tbb-back{padding:11px 20px;border-radius:999px;border:1.5px solid #d6dbe1;background:#fff;color:#051024;font-weight:600;font-size:15px}',
      '.tbb-next{margin-left:auto;padding:12px 26px;border-radius:999px;border:0;background:#071022;color:#fff;font-weight:600;font-size:15px}.tbb-next[disabled]{opacity:.6;cursor:default}',
      '.tbb-skip{display:flex;flex-direction:column;gap:2px;font-size:13px;line-height:1.35}.tbb-skip span{color:#4b5563}.tbb-skip button{border:0;background:none;padding:0;text-align:left;color:#1a7698;font-size:13.5px;font-weight:600;text-decoration:underline;text-underline-offset:3px}',
      '.tbb-done{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;padding:30px 10px}.tbb-done b{font-size:20px;font-family:Montserrat,Arial,sans-serif}.tbb-done p{font-size:14px;color:#4b5563;max-width:440px;line-height:1.55;margin:0}',
      '@media (max-width:600px){.tbb-bg{padding:0}.tbb-box{border-radius:0;min-height:100%}.tbb-top{padding:16px 16px 14px}.tbb-body{padding:18px 16px}.tbb-foot{padding:12px 16px}.tbb-h{font-size:21px}}'
    ].join('');
    document.head.appendChild(st);
  }
  function steps() { return S.product === 'kit' ? ['contact', 'logo', 'style', 'refs', 'card'] : ['contact', 'logo', 'style', 'refs']; }
  function L() { return T[S.lang] || EN; }
  function tag(k) { var l = L(); return '<span class="tbb-tag ' + k + '">' + (k === 'req' ? l.req : k === 'opt' ? l.opt : k === 'rec' ? l.rec : l.upTo5) + '</span>'; }
  function q(t, head, inner, sub) { return '<div class="tbb-q"><div class="tbb-qh">' + tag(t) + '<b>' + head + '</b></div>' + (sub ? '<div class="tbb-hint i">' + sub + '</div>' : '') + inner + '</div>'; }
  function input(k, ph, type) { return '<input class="tbb-in' + (S.bad === k ? ' bad' : '') + '" data-k="' + k + '" type="' + (type || 'text') + '" placeholder="' + esc(ph) + '" aria-label="' + esc(ph) + '" value="' + esc(S.d[k] || '') + '">'; }
  function area(k, ph) { return '<textarea class="tbb-in' + (S.bad === k ? ' bad' : '') + '" data-k="' + k + '" rows="3" placeholder="' + esc(ph) + '" aria-label="' + esc(ph) + '">' + esc(S.d[k] || '') + '</textarea>'; }
  // chips show the visitor's language but store the English word
  function chips(k, labels, max, dots) {
    var on = S.d[k] || [];
    return '<div class="tbb-chips">' + labels.map(function (lab, i) {
      var v = EN[k][i], sel = on.indexOf(v) >= 0;
      return '<button type="button" class="tbb-chip' + (sel ? ' on' : '') + '" aria-pressed="' + sel + '" data-chip="' + k + '" data-v="' + esc(v) + '" data-max="' + (max || 0) + '">' + (dots && dots[i] ? '<i style="background:' + dots[i] + '"></i>' : '') + esc(lab) + '</button>';
    }).join('') + '</div>';
  }
  function one(k, labels, enVals) { return '<div class="tbb-chips">' + labels.map(function (lab, i) { var sel = S.d.card[k] === enVals[i]; return '<button type="button" class="tbb-chip' + (sel ? ' on' : '') + '" aria-pressed="' + sel + '" data-one="' + k + '" data-v="' + esc(enVals[i]) + '">' + esc(lab) + '</button>'; }).join('') + '</div>'; }

  function body() {
    var l = L(), st = S.view;
    if (st === 'later' || st === 'saved') return '<div class="tbb-done"><svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="#eef6e2"/><path d="M14 24.5l6.5 6.5L34 17.5" fill="none" stroke="#4f7a1f" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg><b>' + (st === 'later' ? l.laterDone : l.saved) + '</b><p>' + (st === 'later' ? l.laterSub : (S.mode === 'cart' ? l.toCart : l.savedSub)) + '</p></div>';
    var h = '';
    if (st === 'contact') h = q('req', l.who, '<div class="tbb-grid">' + input('first', l.first) + input('last', l.last) + '</div>' + input('email', l.email, 'email') + input('phone', l.phone, 'tel') + '<div class="tbb-hint">' + l.phoneSub + '</div>', l.whoSub);
    if (st === 'logo') h = q('req', l.nameQ, input('name', l.name) + input('tagline', l.tagline)) + q('req', l.aboutQ, area('about', l.about)) + q('opt', l.usesQ, chips('uses', l.uses));
    if (st === 'style') h = q('up', l.wordsQ + ' <span style="font-weight:400;font-size:12px;color:#6b7280">' + (S.d.words || []).length + '/5</span>', chips('words', l.words, 5))
      + q('opt', l.colorsQ, chips('colors', l.colors, 0, DOTS))
      + q('opt', l.fontQ, '<div class="tbb-fonts">' + l.fonts.map(function (f, i) { var v = EN.fonts[i], sel = S.d.font === v; return '<button type="button" class="tbb-font' + (sel ? ' on' : '') + '" aria-pressed="' + sel + '" data-font="' + esc(v) + '"><span style="font-family:' + FONT_CSS[i] + '">' + (i === 3 ? '?' : 'Aa') + '</span><small>' + esc(f) + '</small></button>'; }).join('') + '</div>');
    if (st === 'refs') h = q('rec', l.refsQ, area('refs', l.refs) + imgs(), l.refsSub) + q('opt', l.notesQ, area('notes', l.notes));
    if (st === 'card') {
      var c = l.card, cin = function (k, type) { return '<input class="tbb-in' + (S.bad === 'card.' + k ? ' bad' : '') + '" data-card="' + k + '" type="' + (type || 'text') + '" placeholder="' + esc(c[k]) + '" aria-label="' + esc(c[k]) + '" value="' + esc(S.d.card[k] || '') + '">'; };
      h = '<div class="tbb-note">' + l.cardIntro + '</div>' + q('req', l.cardQ, '<div class="tbb-grid">' + cin('Name') + cin('Title') + cin('Phone', 'tel') + cin('Email', 'email') + cin('Website') + cin('Social') + '</div>' + cin('Address'))
        + '<div style="display:flex;flex-wrap:wrap;gap:22px"><div class="tbb-q"><b style="font-size:14px">' + l.finish + '</b>' + one('Finish', l.finishes, EN.finishes) + '</div><div class="tbb-q"><b style="font-size:14px">' + l.sides + '</b>' + one('Sides', l.sideOpts, EN.sideOpts) + '</div></div>';
    }
    return h + (S.err ? '<div class="tbb-err" role="alert">' + esc(S.err) + '</div>' : '');
  }
  function imgs() {
    var l = L(), list = S.old.map(function (o) { return { k: 'o' + o.n, name: o.name, url: '' }; }).concat(S.files.map(function (f, i) { return { k: 'f' + i, name: f.name, url: f.data }; }));
    return (list.length ? '<div class="tbb-imgs">' + list.map(function (it) { return '<div class="tbb-img" style="' + (it.url ? 'background-image:url(' + it.url + ')' : '') + '" title="' + esc(it.name) + '">' + (it.url ? '' : esc(it.name.slice(0, 12))) + '<button type="button" data-rmimg="' + it.k + '" aria-label="' + esc(l.remove + ' ' + it.name) + '">×</button></div>'; }).join('') + '</div>' : '')
      + (list.length < 6 ? '<label class="tbb-up"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M5 20h14"/></svg>' + l.upload + '<input type="file" accept="image/*,application/pdf" multiple data-files style="display:none"></label>' : '')
      + '<div class="tbb-hint" style="font-size:12px">' + l.maxImg + '</div>';
  }
  function render() {
    var l = L(), st = steps(), i = st.indexOf(S.view), done = i < 0;
    var lastStep = i === st.length - 1;
    var h = '<div class="tbb-box" role="dialog" aria-modal="true" aria-label="' + esc(l.badge[S.product]) + '">'
      + '<div class="tbb-top"><div class="tbb-row"><span class="tbb-badge">' + esc(l.badge[S.product]) + '</span><div class="tbb-row">'
      + '<div class="tbb-lang" role="group" aria-label="Language">' + ['en', 'pt', 'es'].map(function (k) { return '<button type="button" data-lang="' + k + '" class="' + (S.lang === k ? 'on' : '') + '" aria-pressed="' + (S.lang === k) + '">' + k.toUpperCase() + '</button>'; }).join('') + '</div>'
      + '<button type="button" class="tbb-x" data-close aria-label="' + l.close + '">×</button></div></div>'
      + '<div class="tbb-h">' + l.title + ' <i>' + l.em + '</i></div><div class="tbb-sub">' + l.sub[S.product] + '</div>'
      + '<div class="tbb-prog"><div class="tbb-track"><div class="tbb-fill" style="width:' + (done ? 100 : Math.round(i / st.length * 100)) + '%"></div></div><span class="tbb-steplab">' + (done ? l.done : l.step + ' ' + (i + 1) + ' ' + l.of + ' ' + st.length + ' · ' + l.names[S.view]) + '</span></div></div>'
      + '<div class="tbb-body">' + body() + '</div>';
    if (!done) h += '<div class="tbb-foot">' + (i > 0 ? '<button type="button" class="tbb-back" data-back>' + l.back + '</button>' : '')
      + (i < 2 && S.mode === 'cart' ? '<div class="tbb-skip"><span>' + l.short + '</span><button type="button" data-later>' + l.later + '</button></div>' : '')
      + '<button type="button" class="tbb-next" data-next' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? l.sending : lastStep ? (S.mode === 'cart' ? l.saveCart[S.product] : l.saveInline) : l.next) + '</button></div>';
    else if (S.view === 'later') h += '<div class="tbb-foot"><button type="button" class="tbb-next" data-close>' + l.close + '</button></div>';
    h += '</div>';
    S.el.innerHTML = h;
    var bad = S.el.querySelector('.bad'); if (bad) bad.focus();
  }
  // checks before moving on; returns the field to fix
  function check(view) {
    var d = S.d, l = L();
    if (view === 'contact') { if (!d.first.trim()) return ['first', l.fix.first]; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) return ['email', l.fix.email]; }
    if (view === 'logo') { if (!d.name.trim()) return ['name', l.fix.name]; if (!d.about.trim()) return ['about', l.fix.about]; }
    if (view === 'style' && !(d.words || []).length) return ['words', l.fix.words];
    if (view === 'card' && !(d.card.Name || '').trim()) return ['card.Name', l.fix.cardName];
    return null;
  }
  function save(kind) {
    S.busy = true; S.err = ''; render();
    var payload = { ref: S.ref || undefined, product: S.product, lang: S.lang, data: S.d, images: S.files, keepImages: S.old.map(function (o) { return String(o.n); }), page: location.origin + location.pathname, final: kind === 'final', later: kind === 'later' };
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'save');
        S.ref = j.ref; S.files = []; S.busy = false;
        try { sessionStorage.removeItem('tbd-brief-draft'); } catch (e) {}
        return j;
      })
      .catch(function (e) { S.busy = false; S.err = L().err; render(); throw e; });
  }
  function finish() {
    save('final').then(function (j) {
      S.view = 'saved'; render();
      if (S.mode === 'cart') {
        fetch('/cart/add.js', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ items: [{ id: VARIANT[S.product], quantity: 1, properties: { 'Brief': '#' + j.ref + ' (sent by email)', '_brief': j.ref } }] }) })
          .then(function (r) { if (!r.ok) throw new Error('cart'); window.location.href = '/cart'; })
          .catch(function () { S.view = 'refs'; S.err = L().err; render(); });
      } else {
        var cb = S.onDone, ref = j.ref; setTimeout(function () { close(); if (cb) cb(ref); }, 900);
      }
    }, function () {});
  }
  function keepDraft() { try { sessionStorage.setItem('tbd-brief-draft', JSON.stringify({ product: S.product, lang: S.lang, ref: S.ref, d: S.d, view: S.view })); } catch (e) {} }
  function close() { if (!S) return; S.bg.remove(); document.documentElement.style.overflow = S.ov; S = null; }

  function onClick(e) {
    var t = e.target;
    if (t === S.bg) { keepDraft(); close(); return; }   // click outside closes (answers kept for this visit)
    var b = t.closest('button'); if (!b) return;
    var ds = b.dataset;
    if ('close' in ds) { keepDraft(); close(); return; }
    if (ds.lang) { S.lang = ds.lang; render(); return; }
    if (ds.chip) { var k = ds.chip, a = (S.d[k] || []).slice(), i = a.indexOf(ds.v), max = +ds.max; if (i >= 0) a.splice(i, 1); else if (!max || a.length < max) a.push(ds.v); S.d[k] = a; if (S.bad === k) S.bad = ''; render(); return; }
    if (ds.one) { S.d.card[ds.one] = ds.v; render(); return; }
    if (ds.font) { S.d.font = S.d.font === ds.font ? '' : ds.font; render(); return; }
    if (ds.rmimg) { var key = ds.rmimg; if (key[0] === 'o') S.old = S.old.filter(function (o) { return 'o' + o.n !== key; }); else S.files.splice(+key.slice(1), 1); render(); return; }
    if ('back' in ds) { var st = steps(); S.view = st[Math.max(0, st.indexOf(S.view) - 1)]; S.err = ''; S.bad = ''; render(); S.el.scrollTop = 0; S.bg.scrollTop = 0; return; }
    if ('later' in ds) {
      var bad = check('contact'); if (bad) { S.view = 'contact'; S.bad = bad[0]; S.err = bad[1]; render(); return; }
      save('later').then(function () { S.view = 'later'; render(); }, function () {});
      return;
    }
    if ('next' in ds) {
      var c = check(S.view); if (c) { S.bad = c[0]; S.err = c[1]; render(); return; }
      S.err = ''; S.bad = '';
      var st2 = steps(), ix = st2.indexOf(S.view);
      if (ix === st2.length - 1) { finish(); return; }
      S.view = st2[ix + 1]; keepDraft(); render(); S.bg.scrollTop = 0;
    }
  }
  function onInput(e) {
    var t = e.target;
    if (t.dataset.k) { S.d[t.dataset.k] = t.value; if (S.bad === t.dataset.k) { S.bad = ''; t.classList.remove('bad'); } }
    if (t.dataset.card) S.d.card[t.dataset.card] = t.value;
  }
  // images: big photos are made smaller (2000px, JPEG) so they upload fast
  function onChange(e) {
    if (!e.target.hasAttribute('data-files')) return;
    var files = [].slice.call(e.target.files || []);
    var room = 6 - S.old.length - S.files.length;
    Promise.all(files.slice(0, Math.max(0, room)).map(readFile)).then(function (list) {
      list.forEach(function (f) { if (f) S.files.push(f); }); render();
    });
  }
  function readFile(f) {
    return new Promise(function (ok) {
      if (f.size > 25 * 1024 * 1024) return ok(null);
      var fr = new FileReader();
      fr.onload = function () {
        if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return ok(f.size <= 10 * 1024 * 1024 ? { name: f.name, data: fr.result } : null);
        var im = new Image();
        im.onload = function () {
          var k = Math.min(1, 2000 / Math.max(im.width, im.height));
          if (k === 1 && f.size < 3 * 1024 * 1024) return ok({ name: f.name, data: fr.result });
          var c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
          ok({ name: f.name.replace(/\.\w+$/, '') + '.jpg', data: c.toDataURL('image/jpeg', 0.86) });
        };
        im.onerror = function () { ok(null); };
        im.src = fr.result;
      };
      fr.readAsDataURL(f);
    });
  }
  function blank() { return { first: '', last: '', email: '', phone: '', name: '', tagline: '', about: '', uses: [], words: [], colors: [], font: '', refs: '', notes: '', card: { Finish: 'Matte', Sides: 'Front only' } }; }

  function open(o) {
    o = o || {};
    if (S) close();
    css();
    var draft = null; try { draft = JSON.parse(sessionStorage.getItem('tbd-brief-draft') || 'null'); } catch (e) {}
    var product = o.product === 'kit' ? 'kit' : 'logo';
    if (draft && draft.product !== product) draft = null;
    S = { product: product, mode: o.mode === 'inline' ? 'inline' : 'cart', onDone: o.onDone, lang: (draft && draft.lang) || o.lang || 'en', ref: o.ref || (draft && draft.ref) || '',
      d: (draft && draft.d) || blank(), view: (draft && draft.view) || 'contact', files: [], old: [], err: '', bad: '', busy: false };
    if (!S.d.card) S.d.card = blank().card;
    S.bg = document.createElement('div'); S.bg.className = 'tbb-bg';
    S.el = S.bg; S.ov = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden';
    S.bg.addEventListener('click', onClick); S.bg.addEventListener('input', onInput); S.bg.addEventListener('change', onChange);
    S.bg.addEventListener('keydown', function (e) { if (e.key === 'Escape') { keepDraft(); close(); } });
    document.body.appendChild(S.bg);
    render();
    // picked up from the "finish later" email: load what was saved
    if (o.ref) fetch(API + '?ref=' + encodeURIComponent(o.ref)).then(function (r) { return r.json(); }).then(function (j) {
      if (!S || !j || !j.ok) return;
      S.product = j.product; S.lang = j.lang || S.lang; S.d = Object.assign(blank(), j.data || {}); if (!S.d.card || !Object.keys(S.d.card).length) S.d.card = blank().card;
      S.old = j.images || []; S.view = S.d.name && S.d.about ? 'style' : S.d.first ? 'logo' : 'contact';
      render();
    }).catch(function () {});
    var f = S.bg.querySelector('.tbb-in'); if (f && !o.ref) setTimeout(function () { try { f.focus({ preventScroll: true }); } catch (e) {} }, 50);
  }

  window.TBDBrief = { open: open, close: close };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-brief-open]'); if (!a) return;
    e.preventDefault(); open({ product: a.getAttribute('data-brief-open') });
  });
  var m = /[?&]brief=([0-9a-f]{10})/.exec(location.search);
  if (m) { var go = function () { open({ ref: m[1], product: 'logo' }); }; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go(); }
})();
