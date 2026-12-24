(function () {
  'use strict';

  function elementoSeguro(selector, raiz) {
    try {
      return (raiz || document).querySelector(selector);
    } catch (e) {
      return null;
    }
  }

  /* Tema claro / escuro */
  function iniciarTema() {
    var botao = document.getElementById('themebtn');
    if (botao) {
      var atualizarIcone = function () {
        var claro = document.documentElement.dataset.tema === 'claro';
        botao.textContent = claro ? '☾' : '☀';
        botao.setAttribute('aria-pressed', claro ? 'true' : 'false');
      };
      atualizarIcone();
      botao.addEventListener('click', function () {
        var claro = document.documentElement.dataset.tema === 'claro';
        var novo = claro ? '' : 'claro';
        if (novo) document.documentElement.dataset.tema = novo;
        else delete document.documentElement.dataset.tema;
        try {
          localStorage.setItem('aideblog-tema', novo ? 'claro' : 'escuro');
        } catch (e) {
          // armazenamento local indisponível
        }
        atualizarIcone();
        document.dispatchEvent(new CustomEvent('aideblog:tema'));
      });
    }
  }

  /* Barra de progresso de leitura */
  function iniciarProgresso() {
    var barra = document.getElementById('progress');
    if (!barra) return;
    function atualizar() {
      var raiz = document.documentElement;
      var total = raiz.scrollHeight - raiz.clientHeight;
      var proporcao = total > 0 ? raiz.scrollTop / total : 0;
      barra.style.width = Math.max(0, Math.min(100, proporcao * 100)) + '%';
    }
    window.addEventListener('scroll', atualizar, { passive: true });
    window.addEventListener('resize', atualizar);
    atualizar();
  }

  /* Voltar ao topo */
  function iniciarTopo() {
    var botao = document.getElementById('topbtn');
    if (!botao) return;
    botao.addEventListener('click', function () {
      var reduzir = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduzir ? 'auto' : 'smooth' });
    });
  }

  /* Copiar link */
  function iniciarCopiarLink() {
    var botoes = document.querySelectorAll('[data-copiar-link]');
    botoes.forEach(function (botao) {
      botao.addEventListener('click', function () {
        var url = botao.getAttribute('data-copiar-link') || window.location.href;
        function avisar() {
          var alvo = botao.parentElement ? botao.parentElement.querySelector('.copiado') : null;
          if (alvo) {
            alvo.textContent = 'Link copiado.';
            setTimeout(function () { alvo.textContent = ''; }, 2600);
          } else {
            botao.setAttribute('title', 'Link copiado');
            setTimeout(function () { botao.setAttribute('title', 'Copiar link'); }, 2600);
          }
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(avisar).catch(function () {
            window.prompt('Copie o link abaixo:', url);
          });
        } else {
          window.prompt('Copie o link abaixo:', url);
        }
      });
    });
  }

  /* Compartilhar artigo pelo aparelho ou copiar o link como alternativa */
  function iniciarCompartilharArtigo() {
    document.querySelectorAll('[data-compartilhar-url]').forEach(function (botao) {
      botao.addEventListener('click', function () {
        var url = botao.getAttribute('data-compartilhar-url') || window.location.href;
        var titulo = botao.getAttribute('data-compartilhar-titulo') || document.title;
        function avisar(texto, copiar) {
          var alvo = botao.parentElement ? botao.parentElement.querySelector('.copiado') : null;
          function mostrar() {
            if (alvo) {
              alvo.textContent = texto;
              setTimeout(function () { alvo.textContent = ''; }, 2600);
            }
          }
          if (!copiar) {
            mostrar();
            return;
          }
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(function () { mostrar(); }).catch(function () {
              if (alvo) alvo.textContent = 'Link: ' + url;
            });
          } else if (alvo) {
            alvo.textContent = 'Link: ' + url;
          }
        }
        if (navigator.share) {
          navigator.share({ title: titulo, url: url }).then(function () {
            avisar('Compartilhado.', false);
          }).catch(function (erro) {
            if (erro && erro.name === 'AbortError') return;
            avisar('Link copiado.', true);
          });
          return;
        }
        avisar('Link copiado.', true);
      });
    });
  }

  /* Carrossel de destaques */
  function iniciarCarrossel() {
    var carrosseis = document.querySelectorAll('[data-carousel]');
    carrosseis.forEach(function (carrossel) {
      var slides = Array.prototype.slice.call(carrossel.querySelectorAll('[data-slide]'));
      if (!slides.length) return;
      var pontos = Array.prototype.slice.call(carrossel.querySelectorAll('[data-carousel-dot]'));
      var anterior = carrossel.querySelector('[data-carousel-prev]');
      var proximo = carrossel.querySelector('[data-carousel-next]');
      var atual = 0;
      var pausado = false;
      var reduzir = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      function mostrar(indice) {
        atual = (indice + slides.length) % slides.length;
        slides.forEach(function (slide, i) {
          if (i === atual) slide.removeAttribute('hidden');
          else slide.setAttribute('hidden', '');
        });
        pontos.forEach(function (ponto, i) {
          ponto.classList.toggle('ativo', i === atual);
          ponto.setAttribute('aria-current', i === atual ? 'true' : 'false');
        });
      }

      if (slides.length <= 1) {
        var controles = carrossel.querySelector('.carousel-controles');
        if (controles) controles.hidden = true;
        mostrar(0);
        return;
      }
      if (anterior) anterior.addEventListener('click', function () { mostrar(atual - 1); });
      if (proximo) proximo.addEventListener('click', function () { mostrar(atual + 1); });
      pontos.forEach(function (ponto, i) {
        ponto.addEventListener('click', function () { mostrar(i); });
      });
      carrossel.addEventListener('mouseenter', function () { pausado = true; });
      carrossel.addEventListener('mouseleave', function () { pausado = false; });
      carrossel.addEventListener('focusin', function () { pausado = true; });
      carrossel.addEventListener('focusout', function () { pausado = false; });
      mostrar(0);
      if (!reduzir) {
        setInterval(function () {
          if (!pausado && !document.hidden) mostrar(atual + 1);
        }, 6500);
      }
    });
  }

  /* Nuvem de tags 3D */
  function iniciarNuvemTags() {
    var nuvens = document.querySelectorAll('[data-tagcloud]');
    nuvens.forEach(function (nuvem) {
      var links = Array.prototype.slice.call(nuvem.querySelectorAll('.cloud-link'));
      if (!links.length) return;
      var canvas = nuvem.querySelector('canvas');
      var ctx = canvas ? canvas.getContext('2d') : null;
      var pesos = links.map(function (el) { return Number(el.getAttribute('data-weight')) || 1; });
      var max = Math.max.apply(null, pesos.concat([1]));
      var n = links.length;
      var ax = 0.4;
      var ay = 0.6;
      var vx = 0.0014;
      var vy = 0.0028;
      var arrastando = false;
      var sobre = false;
      var focoDentro = false;
      var ultimoX = 0;
      var ultimoY = 0;
      var reduzir = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      var esferas = links.map(function (el, i) {
        var phi = Math.acos(1 - (2 * (i + 0.5)) / n);
        var theta = Math.PI * (1 + Math.sqrt(5)) * i;
        el.style.fontSize = (11 + 15 * Math.pow(pesos[i] / max, 1.4)).toFixed(1) + 'px';
        return {
          el: el,
          x: Math.cos(theta) * Math.sin(phi),
          y: Math.cos(phi),
          z: Math.sin(theta) * Math.sin(phi),
        };
      });

      function projetar(x, y, z) {
        var y1 = y * Math.cos(ax) - z * Math.sin(ax);
        var z1 = y * Math.sin(ax) + z * Math.cos(ax);
        var x1 = x * Math.cos(ay) + z1 * Math.sin(ay);
        var z2 = -x * Math.sin(ay) + z1 * Math.cos(ay);
        return { x: x1, y: y1, z: z2 };
      }

      function desenharGrade() {
        if (!ctx || !canvas) return;
        var W = canvas.width;
        var H = canvas.height;
        var cx = W / 2;
        var cy = H / 2;
        var R = W * 0.42;
        var claro = document.documentElement.dataset.tema === 'claro';
        ctx.clearRect(0, 0, W, H);
        ctx.strokeStyle = claro ? 'rgba(120,100,40,.20)' : 'rgba(245,197,66,.16)';
        ctx.lineWidth = 1.5;
        function linha(pontos) {
          ctx.beginPath();
          pontos.forEach(function (q, i) {
            var p = projetar(q[0], q[1], q[2]);
            var px = cx + p.x * R;
            var py = cy + p.y * R;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
        }
        var i, j, pts, lat, lon, t;
        for (i = 0; i < 6; i += 1) {
          pts = [];
          lat = -Math.PI / 2 + (Math.PI * (i + 1)) / 7;
          for (j = 0; j <= 60; j += 1) {
            t = (j / 60) * Math.PI * 2;
            pts.push([Math.cos(lat) * Math.cos(t), Math.sin(lat), Math.cos(lat) * Math.sin(t)]);
          }
          linha(pts);
        }
        for (i = 0; i < 8; i += 1) {
          pts = [];
          lon = (i / 8) * Math.PI * 2;
          for (j = 0; j <= 60; j += 1) {
            t = (j / 60) * Math.PI * 2;
            pts.push([Math.cos(t) * Math.cos(lon), Math.sin(t), Math.cos(t) * Math.sin(lon)]);
          }
          linha(pts);
        }
        var g = ctx.createRadialGradient(cx - R * 0.45, cy - R * 0.5, 10, cx - R * 0.45, cy - R * 0.5, R * 0.9);
        g.addColorStop(0, 'rgba(255,255,255,.28)');
        g.addColorStop(0.35, 'rgba(255,255,255,.06)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = claro ? 'rgba(120,100,40,.35)' : 'rgba(245,197,66,.30)';
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.stroke();
      }

      function renderizar() {
        var tamanho = Math.min(nuvem.clientWidth || 250, 250);
        var R = tamanho * 0.37;
        var claro = document.documentElement.dataset.tema === 'claro';
        desenharGrade();
        esferas.forEach(function (o) {
          var p = projetar(o.x, o.y, o.z);
          var frente = (p.z + 1) / 2;
          var escala = 0.88 + 0.18 * frente;
          var opacidade = 0.18 + 0.82 * frente * frente;
          var lum = claro ? 62 - 42 * frente * frente : 34 + 62 * frente * frente;
          o.el.style.transform = 'translate(-50%,-50%) translate(' + (p.x * R).toFixed(1) + 'px,' + (p.y * R).toFixed(1) + 'px) scale(' + escala.toFixed(3) + ')';
          o.el.style.opacity = opacidade.toFixed(3);
          o.el.style.filter = frente > 0.72 ? 'none' : 'blur(' + (1.6 * (1 - frente)).toFixed(2) + 'px)';
          o.el.style.color = 'hsl(0 0% ' + lum.toFixed(0) + '%)';
          o.el.style.textShadow = frente > 0.72 ? '0 0 ' + (6 + 16 * frente).toFixed(1) + 'px rgba(255,255,255,' + (0.25 + 0.5 * frente).toFixed(2) + ')' : 'none';
          o.el.style.fontWeight = frente > 0.72 ? '900' : '600';
          o.el.style.zIndex = String(Math.round((p.z + 1) * 10) + 1);
        });
      }

      nuvem.addEventListener('pointerdown', function (e) {
        if (e.target && e.target.closest && e.target.closest('.cloud-link')) return;
        arrastando = true;
        ultimoX = e.clientX;
        ultimoY = e.clientY;
        if (nuvem.setPointerCapture) {
          try { nuvem.setPointerCapture(e.pointerId); } catch (erro) { /* ignore */ }
        }
      });
      nuvem.addEventListener('pointermove', function (e) {
        if (!arrastando) return;
        ay += (e.clientX - ultimoX) * 0.008;
        ax += (e.clientY - ultimoY) * 0.008;
        ultimoX = e.clientX;
        ultimoY = e.clientY;
      });
      function soltar(e) {
        arrastando = false;
        if (e && nuvem.releasePointerCapture && e.pointerId !== undefined) {
          try { nuvem.releasePointerCapture(e.pointerId); } catch (erro) { /* ignore */ }
        }
      }
      nuvem.addEventListener('pointerup', soltar);
      nuvem.addEventListener('pointercancel', soltar);
      nuvem.addEventListener('pointerenter', function () { sobre = true; });
      nuvem.addEventListener('pointerleave', function () { sobre = false; });
      nuvem.addEventListener('focusin', function () { focoDentro = true; });
      nuvem.addEventListener('focusout', function () { focoDentro = false; });
      document.addEventListener('aideblog:tema', function () { if (reduzir) renderizar(); });

      function quadro() {
        if (!reduzir && !arrastando && !sobre && !focoDentro) {
          ax += vx;
          ay += vy;
        }
        renderizar();
        window.requestAnimationFrame(quadro);
      }
      window.requestAnimationFrame(quadro);
    });
  }

  /* Vídeos incorporados: o iframe só recebe src depois do clique */
  function iniciarVideos() {
    document.querySelectorAll('[data-video-carregar]').forEach(function (botao) {
      botao.addEventListener('click', function () {
        var figura = botao.closest ? botao.closest('.video-incorporado') : botao.parentNode;
        while (figura && !figura.classList?.contains('video-incorporado')) figura = figura.parentNode;
        if (!figura) return;
        var iframe = figura.querySelector('[data-video-iframe]');
        var origem = figura.getAttribute('data-video-src');
        if (!iframe || !origem) return;
        var separador = origem.indexOf('?') === -1 ? '?' : '&';
        iframe.setAttribute('src', origem + separador + 'autoplay=1');
        iframe.removeAttribute('hidden');
        var titulo = figura.getAttribute('data-video-titulo') || 'Vídeo incorporado';
        iframe.setAttribute('title', titulo);
        botao.remove();
        if (typeof iframe.focus === 'function') iframe.focus();
      });
    });
  }

  /* Chat com a assistente de IA do AideBlog */
  function iniciarChat() {
    var botao = document.getElementById('chatbtn');
    var painel = document.getElementById('chat-painel');
    if (!botao || !painel) return;
    var fechar = document.getElementById('chat-fechar');
    var form = document.getElementById('chat-form');
    var input = document.getElementById('chat-input');
    var mensagens = document.getElementById('chat-mensagens');
    var anuncio = document.getElementById('chat-anuncio');
    var disponivel = painel.getAttribute('data-chat-disponivel') === 'true';
    var csrf = painel.getAttribute('data-chat-csrf') || '';
    var aberto = false;
    var enviando = false;
    var revelacaoAtual = null;
    var CHAT_ESPERA_ENTRE_PARTES_MS = 4000;
    var proximaRespostaChatId = 0;
    var botaoEnviar = form ? form.querySelector('button[type="submit"]') : null;
    var CHAVE_CONTEXTO_CHAT = 'aideblog-chat-contexto';
    var contextoChat = {
      historico: [],
      resumo: { nivel: '', tema: '', tema_anterior: '', mudou_tema: false, topicos_sugeridos: [], contato_sugerido: false },
    };

    function normalizarResumoChat(resumo) {
      var bruto = resumo && typeof resumo === 'object' ? resumo : {};
      var topicos = Array.isArray(bruto.topicos_sugeridos)
        ? bruto.topicos_sugeridos
          .filter(function (item) { return typeof item === 'string' && item.trim(); })
          .map(function (item) { return item.trim().slice(0, 80); })
          .slice(-12)
        : [];
      return {
        nivel: typeof bruto.nivel === 'string' ? bruto.nivel.slice(0, 30) : '',
        tema: typeof bruto.tema === 'string' ? bruto.tema.slice(0, 80) : '',
        tema_anterior: typeof bruto.tema_anterior === 'string' ? bruto.tema_anterior.slice(0, 80) : '',
        mudou_tema: bruto.mudou_tema === true,
        topicos_sugeridos: topicos,
        contato_sugerido: bruto.contato_sugerido === true,
      };
    }

    function carregarContextoChat() {
      try {
        var salvo = JSON.parse(localStorage.getItem(CHAVE_CONTEXTO_CHAT) || 'null');
        if (salvo && typeof salvo === 'object') {
          if (Array.isArray(salvo.historico)) {
            contextoChat.historico = salvo.historico
              .filter(function (item) {
                return item && typeof item === 'object' && typeof item.pergunta === 'string';
              })
              .slice(-8)
              .map(function (item) {
                return {
                  pergunta: item.pergunta.slice(0, 500),
                  resposta: typeof item.resposta === 'string' ? item.resposta.slice(0, 1200) : '',
                };
              });
          }
          if (salvo.resumo && typeof salvo.resumo === 'object') {
            contextoChat.resumo = normalizarResumoChat(salvo.resumo);
          }
        }
      } catch (erro) {
        contextoChat = {
          historico: [],
          resumo: { nivel: '', tema: '', tema_anterior: '', mudou_tema: false, topicos_sugeridos: [], contato_sugerido: false },
        };
      }
    }

    function salvarContextoChat() {
      try {
        localStorage.setItem(
          CHAVE_CONTEXTO_CHAT,
          JSON.stringify({
            historico: contextoChat.historico.slice(-8),
            resumo: contextoChat.resumo,
          }),
        );
      } catch (erro) {
        // armazenamento local indisponível: contexto continua só em memória
      }
    }

    function registrarContextoChat(pergunta, resposta, resumo) {
      contextoChat.historico.push({
        pergunta: String(pergunta || '').slice(0, 500),
        resposta: String(resposta || '').slice(0, 1200),
      });
      if (contextoChat.historico.length > 8) {
        contextoChat.historico = contextoChat.historico.slice(-8);
      }
      if (resumo && typeof resumo === 'object' && typeof resumo.nivel === 'string') {
        contextoChat.resumo = normalizarResumoChat(resumo);
      }
      salvarContextoChat();
    }

    carregarContextoChat();

    function atualizarBotaoChat() {
      var rotulo = aberto
        ? 'Fechar chat com a assistente de IA'
        : 'Falar com a assistente de IA';
      botao.setAttribute('aria-expanded', aberto ? 'true' : 'false');
      botao.setAttribute('data-chat-estado', aberto ? 'aberto' : 'fechado');
      botao.setAttribute('aria-label', rotulo);
      botao.setAttribute('title', rotulo);
    }

    function abrir() {
      painel.removeAttribute('hidden');
      aberto = true;
      atualizarBotaoChat();
      if (disponivel && input) setTimeout(function () { input.focus(); }, 30);
    }

    function fecharChat() {
      painel.setAttribute('hidden', '');
      aberto = false;
      atualizarBotaoChat();
      botao.focus();
    }

    function prefereMenosMovimento() {
      return Boolean(
        typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      );
    }

    function usuarioNoFimChat() {
      if (!mensagens) return true;
      return mensagens.scrollHeight - mensagens.scrollTop - mensagens.clientHeight <= 24;
    }

    function rolarChatSeNoFim(noFim) {
      if (!noFim || !mensagens) return;
      mensagens.scrollTop = mensagens.scrollHeight;
    }

    function manterIndicadorVisivelChat(elemento, noFim) {
      if (!noFim || !mensagens || !elemento || !elemento.parentNode) return;
      mensagens.scrollTop = mensagens.scrollHeight;
      var caixa = mensagens.getBoundingClientRect();
      var alvo = elemento.getBoundingClientRect();
      if (alvo.bottom > caixa.bottom - 2 || alvo.top < caixa.top + 2) {
        var ajuste = alvo.bottom - caixa.bottom + 8;
        mensagens.scrollTop = Math.max(
          0,
          Math.min(mensagens.scrollHeight - mensagens.clientHeight, mensagens.scrollTop + ajuste),
        );
      }
    }

    function anunciarRespostaChat(texto) {
      if (!anuncio) return;
      anuncio.textContent = String(texto || '');
    }

    function segmentosPorLinks(texto, links) {
      if (!Array.isArray(links) || links.length === 0) return null;
      var restante = String(texto || '');
      var segmentos = [];
      var validos = links.filter(function (link) {
        return link && typeof link.name === 'string' && link.name && typeof link.address === 'string' && link.address;
      });
      while (restante.length > 0) {
        var melhor = null;
        validos.forEach(function (link) {
          var indice = restante.toLowerCase().indexOf(link.name.toLowerCase());
          if (indice < 0) return;
          if (!melhor || indice < melhor.indice || (indice === melhor.indice && link.name.length > melhor.link.name.length)) {
            melhor = { indice: indice, link: link };
          }
        });
        if (!melhor) {
          segmentos.push({ tipo: 'texto', texto: restante });
          break;
        }
        if (melhor.indice > 0) segmentos.push({ tipo: 'texto', texto: restante.slice(0, melhor.indice) });
        segmentos.push({ tipo: 'link', texto: melhor.link.name, url: melhor.link.address });
        restante = restante.slice(melhor.indice + melhor.link.name.length);
      }
      return segmentos;
    }

    function criarSegmentoVisual(segmento) {
      if (
        segmento &&
        segmento.tipo === 'link' &&
        typeof segmento.url === 'string' &&
        typeof segmento.texto === 'string'
      ) {
        var link = document.createElement('a');
        link.className = 'chat-link';
        link.href = segmento.url;
        link.textContent = segmento.texto;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        return link;
      }
      if (segmento && typeof segmento.texto === 'string') {
        return document.createTextNode(segmento.texto);
      }
      return document.createTextNode('');
    }

    function criarParteAssistente(segmentos) {
      var parte = document.createElement('span');
      parte.className = 'chat-parte';
      (Array.isArray(segmentos) ? segmentos : []).forEach(function (segmento) {
        parte.appendChild(criarSegmentoVisual(segmento));
      });
      return parte;
    }

    function criarIndicadorDigitando(ms) {
      var indicador = document.createElement('div');
      indicador.className = 'chat-digitando';
      indicador.setAttribute('aria-hidden', 'true');
      indicador.setAttribute('data-espera-ms', String(ms || CHAT_ESPERA_ENTRE_PARTES_MS));
      var pontos = document.createElement('span');
      pontos.className = 'chat-digitando-pontos';
      pontos.setAttribute('aria-hidden', 'true');
      for (var i = 0; i < 3; i += 1) {
        var ponto = document.createElement('span');
        ponto.textContent = '.';
        pontos.appendChild(ponto);
      }
      indicador.appendChild(pontos);
      return indicador;
    }

    function removerIndicadorDigitando(elemento) {
      if (elemento && elemento.parentNode) elemento.parentNode.removeChild(elemento);
    }

    function normalizarPartesResposta(dados) {
      if (dados && Array.isArray(dados.partes) && dados.partes.length > 0) {
        var partes = [];
        dados.partes.forEach(function (parte) {
          var segmentos = Array.isArray(parte)
            ? parte
            : parte && Array.isArray(parte.segmentos)
              ? parte.segmentos
              : null;
          if (segmentos && segmentos.length > 0) partes.push(segmentos);
        });
        if (partes.length > 0) return partes;
      }
      var texto = dados && typeof dados.resposta === 'string' ? dados.resposta : '';
      if (dados && Array.isArray(dados.segmentos) && dados.segmentos.length > 0) {
        return [dados.segmentos];
      }
      if (texto && dados && Array.isArray(dados.links) && dados.links.length > 0) {
        var segmentosLinks = segmentosPorLinks(texto, dados.links);
        if (segmentosLinks && segmentosLinks.length > 0) return [segmentosLinks];
      }
      return texto ? [[{ tipo: 'texto', texto: texto }]] : [];
    }

    function criarCardAssistente(segmentos, estado, indice) {
      var el = document.createElement('div');
      el.className = 'chat-msg chat-msg-assistente chat-parte';
      el.setAttribute('aria-live', 'off');
      el.setAttribute('data-chat-partes', String(estado.partes.length));
      el.setAttribute('data-chat-parte-atual', String(indice + 1));
      el.setAttribute('data-chat-revelando', estado.completo ? 'false' : 'true');
      el.setAttribute('data-chat-espera-ms', String(CHAT_ESPERA_ENTRE_PARTES_MS));
      el.setAttribute('data-chat-resposta', estado.respostaId);
      (Array.isArray(segmentos) ? segmentos : []).forEach(function (segmento) {
        el.appendChild(criarSegmentoVisual(segmento));
      });
      return el;
    }

    function atualizarCardsEstado(estado) {
      estado.cards.forEach(function (card) {
        card.setAttribute('data-chat-partes', String(estado.partes.length));
        card.setAttribute('data-chat-parte-atual', String(estado.indice + 1));
        card.setAttribute('data-chat-revelando', estado.completo ? 'false' : 'true');
      });
    }

    function revelarRespostaChat(dados, opcoes) {
      if (!mensagens) return;
      var cfg = opcoes || {};
      var digitandoPendente = cfg.digitando || null;
      var enviadoEm = Number(cfg.enviadoEm) || Date.now();
      var textoCompleto = dados && typeof dados.resposta === 'string' ? dados.resposta : '';
      var partes = normalizarPartesResposta(dados);
      if (!textoCompleto) {
        textoCompleto = partes
          .map(function (segmentos) {
            return segmentos.map(function (s) { return typeof s.texto === 'string' ? s.texto : ''; }).join('');
          })
          .join('\n\n');
      }
      anunciarRespostaChat(textoCompleto);
      if (!partes.length) {
        removerIndicadorDigitando(digitandoPendente);
        return;
      }

      var semEspera = prefereMenosMovimento();
      var estado = {
        respostaId: String(++proximaRespostaChatId),
        partes: partes,
        cards: [],
        indice: -1,
        timer: null,
        digitando: null,
        completo: false,
      };

      function limparTimer() {
        if (estado.timer) {
          window.clearTimeout(estado.timer);
          estado.timer = null;
        }
      }

      function removerDigitando() {
        removerIndicadorDigitando(estado.digitando);
        estado.digitando = null;
      }

      function mostrarDigitando(ms, noFim) {
        if (estado.digitando && estado.digitando.parentNode) {
          estado.digitando.setAttribute('data-espera-ms', String(ms));
          manterIndicadorVisivelChat(estado.digitando, noFim);
          return;
        }
        removerDigitando();
        estado.digitando = criarIndicadorDigitando(ms);
        mensagens.appendChild(estado.digitando);
        manterIndicadorVisivelChat(estado.digitando, noFim);
      }

      function finalizar() {
        if (estado.completo) return;
        estado.completo = true;
        limparTimer();
        removerDigitando();
        atualizarCardsEstado(estado);
        if (revelacaoAtual === estado) revelacaoAtual = null;
      }

      function revelarParte(indice) {
        if (estado.completo) return;
        var noFim = usuarioNoFimChat();
        estado.indice = indice;
        var card = criarCardAssistente(partes[indice], estado, indice);
        estado.cards.push(card);
        mensagens.appendChild(card);
        atualizarCardsEstado(estado);
        rolarChatSeNoFim(noFim);
      }

      function agendarProxima() {
        if (estado.completo) return;
        if (estado.indice >= partes.length - 1) {
          finalizar();
          return;
        }
        var ms = CHAT_ESPERA_ENTRE_PARTES_MS;
        var noFim = usuarioNoFimChat();
        mostrarDigitando(ms, noFim);
        estado.timer = window.setTimeout(function () {
          estado.timer = null;
          if (estado.completo) return;
          removerDigitando();
          revelarParte(estado.indice + 1);
          agendarProxima();
        }, ms);
      }

      estado.completar = function () {
        if (estado.completo) return;
        limparTimer();
        removerDigitando();
        if (estado.indice < partes.length - 1) {
          var noFim = usuarioNoFimChat();
          for (var i = estado.indice + 1; i < partes.length; i += 1) {
            estado.indice = i;
            var card = criarCardAssistente(partes[i], estado, i);
            estado.cards.push(card);
            mensagens.appendChild(card);
          }
          atualizarCardsEstado(estado);
          rolarChatSeNoFim(noFim);
        }
        finalizar();
      };

      if (semEspera) {
        removerIndicadorDigitando(digitandoPendente);
        var noFimInicio = usuarioNoFimChat();
        partes.forEach(function (segmentos, indice) {
          estado.indice = indice;
          var card = criarCardAssistente(segmentos, estado, indice);
          estado.cards.push(card);
          mensagens.appendChild(card);
        });
        estado.indice = partes.length - 1;
        estado.completo = true;
        atualizarCardsEstado(estado);
        rolarChatSeNoFim(noFimInicio);
        return;
      }

      var noFimAntesPrimeira = usuarioNoFimChat();
      if (digitandoPendente && digitandoPendente.parentNode) {
        estado.digitando = digitandoPendente;
        estado.digitando.setAttribute('data-espera-ms', String(CHAT_ESPERA_ENTRE_PARTES_MS));
        manterIndicadorVisivelChat(estado.digitando, noFimAntesPrimeira);
      } else {
        mostrarDigitando(CHAT_ESPERA_ENTRE_PARTES_MS, noFimAntesPrimeira);
      }
      revelacaoAtual = estado;
      var esperaPrimeira = Math.max(0, CHAT_ESPERA_ENTRE_PARTES_MS - Math.max(0, Date.now() - enviadoEm));
      estado.timer = window.setTimeout(function () {
        estado.timer = null;
        if (estado.completo) return;
        removerDigitando();
        revelarParte(0);
        agendarProxima();
      }, esperaPrimeira);
    }

    function adicionarMensagem(texto, tipo, segmentos, links) {
      if (!mensagens) return null;
      var el = document.createElement('div');
      el.className = 'chat-msg chat-msg-' + tipo;
      if (tipo === 'assistente' && Array.isArray(links) && links.length > 0) {
        segmentos = segmentosPorLinks(texto, links) || segmentos;
      }
      if (tipo === 'assistente' && Array.isArray(segmentos) && segmentos.length > 0) {
        var conteudo = document.createElement('div');
        conteudo.className = 'chat-msg-conteudo';
        var parte = criarParteAssistente(segmentos);
        conteudo.appendChild(parte);
        el.appendChild(conteudo);
        if (!parte.childNodes.length) el.textContent = texto;
      } else {
        el.textContent = texto;
      }
      var noFim = usuarioNoFimChat();
      mensagens.appendChild(el);
      if (noFim || tipo === 'usuario') mensagens.scrollTop = mensagens.scrollHeight;
      return el;
    }

    function mostrarErroComRetry(mensagem, pergunta) {
      if (!mensagens) return;
      var el = document.createElement('div');
      el.className = 'chat-msg chat-msg-erro';
      var texto = document.createElement('span');
      texto.className = 'chat-erro-texto';
      texto.textContent = mensagem;
      el.appendChild(texto);
      if (typeof pergunta === 'string') {
        var tentar = document.createElement('button');
        tentar.type = 'button';
        tentar.className = 'chat-retry';
        tentar.textContent = 'Tentar de novo';
        tentar.addEventListener('click', function () {
          if (enviando) return;
          tentar.disabled = true;
          enviarPergunta(pergunta, { mostrarUsuario: false, erroEl: el });
        });
        el.appendChild(tentar);
      }
      var noFim = usuarioNoFimChat();
      mensagens.appendChild(el);
      if (noFim) mensagens.scrollTop = mensagens.scrollHeight;
    }

    function enviarPergunta(texto, opcoes) {
      var cfg = opcoes || {};
      if (enviando) return;
      if (revelacaoAtual) revelacaoAtual.completar();
      if (cfg.erroEl && cfg.erroEl.parentNode) cfg.erroEl.remove();
      if (cfg.mostrarUsuario !== false) adicionarMensagem(texto, 'usuario');
      enviando = true;
      if (botaoEnviar) botaoEnviar.disabled = true;
      var enviadoEm = Date.now();
      var pensando = null;
      if (!prefereMenosMovimento()) {
        pensando = criarIndicadorDigitando(CHAT_ESPERA_ENTRE_PARTES_MS);
        var noFimEnvio = usuarioNoFimChat();
        mensagens.appendChild(pensando);
        manterIndicadorVisivelChat(pensando, noFimEnvio);
      }
      function finalizar() {
        removerIndicadorDigitando(pensando);
        pensando = null;
        enviando = false;
        if (botaoEnviar && !input.disabled) botaoEnviar.disabled = false;
      }
      fetch('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({
          mensagem: texto,
          contexto: {
            historico: contextoChat.historico.slice(-8),
            resumo: contextoChat.resumo,
          },
        }),
      })
        .then(function (resposta) {
          return resposta.json().catch(function () { return null; }).then(function (dados) {
            return { ok: resposta.ok, dados: dados };
          });
        })
        .then(function (resultado) {
          if (resultado.ok && resultado.dados && typeof resultado.dados.resposta === 'string') {
            revelarRespostaChat(resultado.dados, { digitando: pensando, enviadoEm: enviadoEm });
            pensando = null;
            registrarContextoChat(texto, resultado.dados.resposta, resultado.dados.contexto_resumo);
            return;
          }
          removerIndicadorDigitando(pensando);
          pensando = null;
          var erro = (resultado.dados && resultado.dados.erro) || {};
          var tipoErro = String(erro.tipo || '');
          var codigo = String(erro.codigo || '');
          if (tipoErro === 'configuration' || codigo === 'chat_indisponivel') {
            var mensagemConfig =
              typeof erro.mensagem === 'string' && erro.mensagem
                ? erro.mensagem
                : 'O chat com o assistente está indisponível no momento. Fale com a equipe pela página de Contato.';
            mostrarErroComRetry(mensagemConfig, null);
            return;
          }
          if (codigo === 'limite_chat') {
            mostrarErroComRetry(
              'Você fez várias perguntas em pouco tempo. Pode continuar lendo o blog ou tentar de novo em instantes.',
              texto,
            );
            return;
          }
          if (tipoErro === 'quota') {
            var mensagemCota =
              typeof erro.mensagem === 'string' && erro.mensagem
                ? erro.mensagem
                : 'O assistente está com bastante procura agora. Tente de novo em instantes ou pergunte algo que já está na base.';
            mostrarErroComRetry(mensagemCota, texto);
            return;
          }
          var mensagemErro =
            typeof erro.mensagem === 'string' && erro.mensagem
              ? erro.mensagem
              : 'O assistente não conseguiu responder agora. Tente novamente em instantes ou fale com a equipe pela página de Contato.';
          mostrarErroComRetry(mensagemErro, texto);
        })
        .catch(function () {
          removerIndicadorDigitando(pensando);
          pensando = null;
          mostrarErroComRetry('Sem conexão com o assistente agora. Verifique sua internet e tente novamente.', texto);
        })
        .finally(finalizar);
    }

    botao.addEventListener('click', function () {
      if (aberto) fecharChat();
      else abrir();
    });
    if (fechar) fechar.addEventListener('click', fecharChat);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && aberto) fecharChat();
    });
    document.querySelectorAll('[data-abrir-chat]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        abrir();
      });
    });
    if (!disponivel || !form || !input) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (enviando) return;
      var texto = input.value.trim();
      if (!texto) {
        adicionarMensagem('Escreva uma pergunta para o assistente.', 'erro');
        input.focus();
        return;
      }
      input.value = '';
      enviarPergunta(texto);
    });
  }

  /* FAQ: menu lateral recolhível, com submenus por categoria */
  function iniciarFaqLateral() {
    var alternar = document.querySelector('[data-faq-sidebar-toggle]');
    var menu = document.getElementById('faq-menu-lateral');
    if (!alternar || !menu) return;
    var compacto = window.matchMedia && window.matchMedia('(max-width: 980px)').matches;
    function definirMenu(aberto) {
      alternar.setAttribute('aria-expanded', aberto ? 'true' : 'false');
      menu.hidden = !aberto;
    }
    definirMenu(!compacto);
    alternar.addEventListener('click', function () {
      definirMenu(alternar.getAttribute('aria-expanded') !== 'true');
    });
  }


  /* FAQ do painel: grupos em cascata conforme a categoria escolhida */
  function iniciarFiltroFaq() {
    var form = document.querySelector('form[data-grupos-faq]');
    if (!form) return;
    var categoria = form.querySelector('select[name="categoria_id"]');
    var grupo = form.querySelector('select[name="grupo_id"]');
    if (!categoria || !grupo) return;
    var todos = [];
    try { todos = JSON.parse(form.getAttribute('data-grupos-faq') || '[]'); } catch (e) { todos = []; }
    function atualizar() {
      var escolha = String(categoria.value || '');
      var atual = String(grupo.value || '');
      var disponiveis = todos.filter(function (item) {
        if (!escolha) return true;
        return Array.isArray(item.categorias) && item.categorias.map(String).indexOf(escolha) !== -1;
      });
      grupo.innerHTML = '';
      var opcaoInicial = document.createElement('option');
      opcaoInicial.value = '';
      opcaoInicial.textContent = 'Todos os grupos';
      grupo.appendChild(opcaoInicial);
      disponiveis.forEach(function (item) {
        var opcao = document.createElement('option');
        opcao.value = String(item.id);
        opcao.textContent = item.nome;
        if (String(item.id) === atual) opcao.selected = true;
        grupo.appendChild(opcao);
      });
      if (atual && !disponiveis.some(function (item) { return String(item.id) === atual; })) {
        grupo.value = '';
      }
    }
    categoria.addEventListener('change', atualizar);
  }

  /* Confirmação em ações destrutivas */
  function iniciarConfirmacao() {
    document.querySelectorAll('form[data-confirm]').forEach(function (form) {
      form.addEventListener('submit', function (e) {
        if (!window.confirm(form.getAttribute('data-confirm'))) e.preventDefault();
      });
    });
  }

  function iniciar() {
    iniciarTema();
    iniciarProgresso();
    iniciarTopo();
    iniciarCopiarLink();
    iniciarCompartilharArtigo();
    iniciarCarrossel();
    iniciarNuvemTags();
    iniciarVideos();
    iniciarFaqLateral();
    iniciarChat();
    iniciarFiltroFaq();
    iniciarConfirmacao();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
