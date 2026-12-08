const SUPABASE_URL = "https://nlynbrrrybgufwmcjhmu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JtRhd51yYCWEEfHCs50Cjw_RSS-_kAu";
const BACKEND_RENDER_URL = window.location.origin;

const TEXTO_BUSCANDO = "un momento";
const TITULO_INICIAL = "¿En qué te ayudo?";
const SUBTITULO_INICIAL = "Selecciona, escribe o envíame un audio";
const TITULO_PLANTILLAS = "Plantillas y Fotos para liquidación";

const MENSAJES_ASISTENTE = {
  inicio: "Hola, para empezar elige una opción",
  plantilla: "Aquí puedes rellenar tu Plantilla, copiarlas o ver Fotos a adjuntar",
  ot: "Escribe el número de OT para continuar",
  carga: "Indica el comercio o modelo de POS para la carga",
  release: "Indica el comercio para revisar su Reléase",
  problema: "Describe la falla o error que presenta el POS",
  guia: "Indica el comercio o modelo de POS para la guía",
  buscando: "Buscando la información solicitada",
  respuesta: "Consulta completada"
};

const SALUDOS_ALEATORIOS = [
  "¡Hola! ¿Qué tal?",
  "¡Hey! ¿Todo bien por ahí?",
  "¡Qué tal! Por aquí ando.",
  "¡Hola! ¿Cómo va todo?"
];

const AVISOS_ALEATORIOS = [
  "Aquí estoy si necesitas revisar algo.",
  "Cuando quieras, elige una opción.",
  "Todo listo para continuar.",
  "¿Revisamos alguna OT o guía?"
];

const PROBABILIDAD_SALUDO = 0.22;

const chat = document.getElementById('chat');
const chatScroll = document.getElementById('chat-scroll');
const promptHint = document.getElementById('prompt-hint');
const audioBlockedNotice = document.getElementById('audio-blocked-notice');
const suggestionsGrid = document.getElementById('suggestions-grid');
const liquidacionPanel = document.getElementById('liquidacion-panel');
const otBox = document.getElementById('ot-box');
const welcomeHeading = document.getElementById('welcome-heading');
const welcomeSubtitle = document.getElementById('welcome-subtitle');
const assistantBubble = document.getElementById('assistant-bubble');
const assistantAvatarBtn = document.getElementById('assistant-avatar-btn');

let audioCheckTimer = null;
let ultimoMensajeAleatorio = "";
let assistantHideTimer = null;

let zoomScale = 1;
let zoomTranslateX = 0;
let zoomTranslateY = 0;
let activePointers = new Map();
let initialPinchDistance = null;
let initialPinchScale = 1;
let lastPanPoint = null;

const ACCIONES_BOTONES = {
  carga: {
    texto: "Carga ",
    aviso: "Ejemplo: Carga A910 Ripley",
    mensajeAsistente: MENSAJES_ASISTENTE.carga
  },
  release: {
    texto: "Reléase ",
    aviso: "Ejemplo: Versión Lane7000 Saga",
    mensajeAsistente: MENSAJES_ASISTENTE.release
  },
  problema: {
    texto: "Problema ",
    aviso: "Ejemplo: Problema Código 89",
    mensajeAsistente: MENSAJES_ASISTENTE.problema
  },
  guia: {
    texto: "Guia ",
    aviso: "Guía Aruma P10",
    mensajeAsistente: MENSAJES_ASISTENTE.guia
  }
};

function ocultarMensajeAsistente() {
  if (!assistantBubble) return;
  assistantBubble.classList.add("is-hidden");
}

function setMensajeAsistente(texto) {
  if (!assistantBubble) return;

  clearTimeout(assistantHideTimer);
  assistantBubble.classList.remove("is-hidden");

  assistantBubble.innerHTML = "";
  const spanTexto = document.createElement("span");
  spanTexto.className = "assistant-text-anim";
  spanTexto.textContent = texto;
  assistantBubble.appendChild(spanTexto);

  assistantBubble.classList.remove("message-anim");
  void assistantBubble.offsetWidth;
  assistantBubble.classList.add("message-anim");

  if (assistantAvatarBtn) {
    assistantAvatarBtn.classList.remove("speaking-anim");
    void assistantAvatarBtn.offsetWidth;
    assistantAvatarBtn.classList.add("speaking-anim");
  }

  assistantHideTimer = setTimeout(() => {
    ocultarMensajeAsistente();
  }, 5000);
}

function elegirSinRepetir(lista) {
  if (!lista.length) return "";
  if (lista.length === 1) return lista[0];
  const candidatas = lista.filter(item => item !== ultimoMensajeAleatorio);
  const elegida = candidatas[Math.floor(Math.random() * candidatas.length)];
  ultimoMensajeAleatorio = elegida;
  return elegida;
}

function accionAleatoriaAsistente() {
  const debeSaludar = Math.random() < PROBABILIDAD_SALUDO;
  const mensaje = debeSaludar
    ? elegirSinRepetir(SALUDOS_ALEATORIOS)
    : elegirSinRepetir(AVISOS_ALEATORIOS);
  setMensajeAsistente(mensaje);
}

function asegurarBotonFlechaOT() {
  if (!otBox || document.getElementById('ot-search-btn')) return;
  const btnFlecha = document.createElement('button');
  btnFlecha.id = 'ot-search-btn';
  btnFlecha.type = 'button';
  btnFlecha.className = 'ot-search-btn';
  btnFlecha.title = 'Buscar por número de OT';
  btnFlecha.setAttribute('aria-label', 'Buscar por número de OT');
  btnFlecha.textContent = '>';
  btnFlecha.onclick = buscarPorOT;
  otBox.appendChild(btnFlecha);
}

function filtrarSoloNumerosOT(inputEl) {
  const soloNumeros = String(inputEl.value || "").replace(/[^0-9]/g, "").slice(0, 8);
  if (inputEl.value !== soloNumeros) {
    inputEl.value = soloNumeros;
  }
  actualizarMensajePorOT(soloNumeros);
}

function aplicarTransformacionZoom() {
  const zoomImg = document.getElementById("zoom-image");
  if (!zoomImg) return;
  zoomImg.style.transform = `translate3d(${zoomTranslateX}px, ${zoomTranslateY}px, 0) scale(${zoomScale})`;
}

function resetearZoom() {
  zoomScale = 1;
  zoomTranslateX = 0;
  zoomTranslateY = 0;
  activePointers.clear();
  initialPinchDistance = null;
  lastPanPoint = null;
  aplicarTransformacionZoom();
}

function abrirModalSegunOT() {
  const modal = document.getElementById("modal_segun_ot");
  const titleEl = document.getElementById("modal-ot-title");
  const loadingEl = document.getElementById("modal-ot-loading");
  const statusEl = document.getElementById("modal-ot-status");
  const contentEl = document.getElementById("modal-ot-content");
  const thumbEl = document.getElementById("modal-ot-thumb");
  const tipoEl = document.getElementById("modal-ot-tipo");
  const numeroEl = document.getElementById("modal-ot-numero");
  const comercioEl = document.getElementById("modal-ot-comercio");
  const datosEl = document.getElementById("modal-ot-datos");
  const listaEl = document.getElementById("modal-ot-datos-lista");
  if (!modal) return;

  if (titleEl) {
    titleEl.textContent = "buscando OT";
    titleEl.style.display = "block";
  }
  if (loadingEl) {
    loadingEl.style.display = "flex";
  }
  if (statusEl) {
    statusEl.style.display = "none";
    statusEl.textContent = "";
  }
  if (contentEl) {
    contentEl.style.display = "none";
  }
  if (thumbEl) {
    thumbEl.removeAttribute("src");
  }
  if (tipoEl) tipoEl.textContent = "";
  if (numeroEl) numeroEl.textContent = "";
  if (comercioEl) comercioEl.textContent = "";
  if (datosEl) datosEl.style.display = "none";
  if (listaEl) listaEl.textContent = "";

  modal.hidden = false;
}

function cerrarModalSegunOT() {
  const modal = document.getElementById("modal_segun_ot");
  if (modal) modal.hidden = true;
}

function abrirModalZoomImg(src) {
  if (!src) return;
  const zoomModal = document.getElementById("modal_zoom_img");
  const zoomImg = document.getElementById("zoom-image");
  if (!zoomModal || !zoomImg) return;

  resetearZoom();
  zoomImg.src = src;
  zoomModal.hidden = false;
}

function cerrarModalZoomImg() {
  const zoomModal = document.getElementById("modal_zoom_img");
  if (zoomModal) zoomModal.hidden = true;
  resetearZoom();
}

function inicializarGestosZoom() {
  const viewport = document.getElementById("zoom-viewport");
  if (!viewport || viewport.dataset.gestosListos === "1") return;
  viewport.dataset.gestosListos = "1";

  const distanciaEntrePunteros = (p1, p2) => Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY);

  viewport.addEventListener("pointerdown", (e) => {
    viewport.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    if (activePointers.size === 2) {
      const [p1, p2] = Array.from(activePointers.values());
      initialPinchDistance = distanciaEntrePunteros(p1, p2);
      initialPinchScale = zoomScale;
      lastPanPoint = null;
    } else if (activePointers.size === 1) {
      lastPanPoint = { x: e.clientX, y: e.clientY };
    }
  });

  viewport.addEventListener("pointermove", (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    if (activePointers.size === 2 && initialPinchDistance) {
      const [p1, p2] = Array.from(activePointers.values());
      const distActual = distanciaEntrePunteros(p1, p2);
      const factor = distActual / initialPinchDistance;
      zoomScale = Math.min(5, Math.max(1, initialPinchScale * factor));
      if (zoomScale === 1) {
        zoomTranslateX = 0;
        zoomTranslateY = 0;
      }
      aplicarTransformacionZoom();
    } else if (activePointers.size === 1 && lastPanPoint && zoomScale > 1) {
      const dx = e.clientX - lastPanPoint.x;
      const dy = e.clientY - lastPanPoint.y;
      zoomTranslateX += dx;
      zoomTranslateY += dy;
      lastPanPoint = { x: e.clientX, y: e.clientY };
      aplicarTransformacionZoom();
    }
  });

  const liberarPuntero = (e) => {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
      initialPinchDistance = null;
    }
    if (activePointers.size === 1) {
      const unico = Array.from(activePointers.values())[0];
      lastPanPoint = { x: unico.clientX, y: unico.clientY };
    } else if (activePointers.size === 0) {
      lastPanPoint = null;
    }
  };

  viewport.addEventListener("pointerup", liberarPuntero);
  viewport.addEventListener("pointercancel", liberarPuntero);
}

async function extraerDatosDeCaptura(artifactNombre, valorOT) {
  const tipoEl = document.getElementById("modal-ot-tipo");
  const numeroEl = document.getElementById("modal-ot-numero");
  const comercioEl = document.getElementById("modal-ot-comercio");
  const datosEl = document.getElementById("modal-ot-datos");
  const listaEl = document.getElementById("modal-ot-datos-lista");
  if (!artifactNombre) return;

  if (numeroEl) {
    numeroEl.textContent = `OT: ${valorOT}`;
  }
  if (datosEl && listaEl) {
    datosEl.style.display = "flex";
    listaEl.textContent = "- Extrayendo datos de la captura...";
  }

  try {
    const resp = await fetch(`${BACKEND_RENDER_URL}/api/extraer-ot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ artifact: artifactNombre })
    });

    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error?.message || "No se pudieron extraer datos de la imagen.");
    }

    const otFinal = (data.numero_ot || valorOT || "").trim();
    if (tipoEl) {
      tipoEl.textContent = data.tipo_atencion || "";
    }
    if (numeroEl) {
      numeroEl.textContent = `OT: ${otFinal}`;
    }
    if (comercioEl) {
      comercioEl.textContent = data.comercio || "";
    }
    if (datosEl && listaEl) {
      if (data.lista) {
        datosEl.style.display = "flex";
        listaEl.textContent = data.lista;
      } else {
        datosEl.style.display = "none";
        listaEl.textContent = "";
      }
    }
  } catch (err) {
    if (datosEl && listaEl) {
      datosEl.style.display = "flex";
      listaEl.textContent = `- No se pudieron extraer datos: ${err.message}`;
    }
  }
}

function copiarDatosOT() {
  const listaEl = document.getElementById("modal-ot-datos-lista");
  const btn = document.getElementById("btn-copiar-datos-ot");
  if (!listaEl || !listaEl.textContent.trim()) return;

  navigator.clipboard.writeText(listaEl.textContent.trim());
  if (btn) {
    btn.textContent = "✓ Copiado";
    setTimeout(() => { btn.textContent = "📋 Copiar lista"; }, 1500);
  }
}

async function buscarPorOT() {
  const otInput = document.getElementById('ot-input');
  const valorOT = otInput ? otInput.value.replace(/[^0-9]/g, "").slice(0, 8).trim() : "";

  if (!valorOT) {
    setMensajeAsistente("Ingresa el número de OT para buscar.");
    if (otInput) otInput.focus();
    return;
  }

  if (valorOT.length !== 8) {
    setMensajeAsistente("El número de OT debe tener 8 dígitos.");
    return;
  }

  ocultarAvisoIndicacion();
  ocultarAvisoAudioBloqueado();
  setMensajeAsistente(`Buscando OT ${valorOT}`);

  abrirModalSegunOT();

  const titleEl = document.getElementById("modal-ot-title");
  const loadingEl = document.getElementById("modal-ot-loading");
  const statusEl = document.getElementById("modal-ot-status");
  const contentEl = document.getElementById("modal-ot-content");
  const thumbEl = document.getElementById("modal-ot-thumb");
  const numeroEl = document.getElementById("modal-ot-numero");

  try {
    const resp = await fetch(`${BACKEND_RENDER_URL}/api/buscar-ot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ot: valorOT })
    });

    const data = await resp.json();
    if (!resp.ok || !data.modal_image_url) {
      throw new Error(data.detail || "No se pudo obtener la captura del modal.");
    }

    if (loadingEl) loadingEl.style.display = "none";
    if (statusEl) statusEl.style.display = "none";
    if (titleEl) titleEl.style.display = "none";
    if (thumbEl) {
      thumbEl.src = `${BACKEND_RENDER_URL}${data.modal_image_url}`;
    }
    if (numeroEl) {
      numeroEl.textContent = `OT: ${valorOT}`;
    }
    if (contentEl) {
      contentEl.style.display = "flex";
    }

    setMensajeAsistente(`OT ${valorOT} encontrada`);

    const nombreArtifact = data.modal_image_url.split("/").pop();
    await extraerDatosDeCaptura(nombreArtifact, valorOT);
  } catch (err) {
    if (loadingEl) loadingEl.style.display = "none";
    if (contentEl) contentEl.style.display = "none";
    if (titleEl) {
      titleEl.style.display = "block";
      titleEl.textContent = "Error al consultar OT";
    }
    if (statusEl) {
      statusEl.style.display = "block";
      statusEl.textContent = `Error: ${err.message}`;
    }
    setMensajeAsistente("No se pudo consultar la OT");
  }
}

function mostrarAvisoAudioBloqueado(mensaje = "El navegador bloqueó o no pudo reproducir el audio automáticamente.") {
  audioBlockedNotice.textContent = mensaje;
  audioBlockedNotice.style.display = "block";
}

function ocultarAvisoAudioBloqueado() {
  audioBlockedNotice.style.display = "none";
}

function mostrarAvisoIndicacion(textoAviso) {
  promptHint.textContent = textoAviso;
  promptHint.style.display = "block";
}

function ocultarAvisoIndicacion() {
  promptHint.style.display = "none";
  promptHint.textContent = "";
}

function mostrarSugerenciasPrincipales() {
  if (welcomeHeading) welcomeHeading.textContent = TITULO_INICIAL;
  if (welcomeSubtitle) {
    welcomeSubtitle.textContent = SUBTITULO_INICIAL;
    welcomeSubtitle.style.display = "block";
  }
  if (suggestionsGrid) {
    suggestionsGrid.style.display = "grid";
  }
  if (liquidacionPanel) {
    liquidacionPanel.style.display = "none";
  }
}

function abrirOpcionesPlantilla() {
  ocultarAvisoIndicacion();
  ocultarAvisoAudioBloqueado();

  if (welcomeHeading) welcomeHeading.textContent = TITULO_PLANTILLAS;
  if (welcomeSubtitle) welcomeSubtitle.style.display = "none";
  if (suggestionsGrid) suggestionsGrid.style.display = "none";
  if (liquidacionPanel) liquidacionPanel.style.display = "flex";

  asegurarBotonFlechaOT();
  setMensajeAsistente(MENSAJES_ASISTENTE.plantilla);
}

function seleccionarOpcionLiquidacion(opcion) {
  const otInput = document.getElementById('ot-input');
  const numeroOT = otInput ? otInput.value.trim() : "";
  if (numeroOT) {
    setMensajeAsistente(`${opcion} — OT ${numeroOT}`);
  } else {
    setMensajeAsistente(`${opcion} seleccionada`);
  }
}

function actualizarMensajePorOT(valor) {
  const limpio = String(valor || "").trim();
  if (limpio) {
    setMensajeAsistente(`OT ingresada: ${limpio}`);
  } else {
    setMensajeAsistente(MENSAJES_ASISTENTE.ot);
  }
}

function ocultarBienvenida() {
  const welcome = document.getElementById('welcome-screen');
  if (welcome) welcome.style.display = 'none';
}

function limpiarChat() {
  if ("speechSynthesis" in window) {
    speechSynthesis.cancel();
  }
  clearTimeout(audioCheckTimer);
  ocultarAvisoIndicacion();
  ocultarAvisoAudioBloqueado();
  mostrarSugerenciasPrincipales();

  const otInput = document.getElementById('ot-input');
  if (otInput) otInput.value = "";

  const filas = chat.querySelectorAll('.msg-row');
  filas.forEach(f => f.remove());
  const welcome = document.getElementById('welcome-screen');
  if (welcome) welcome.style.display = 'flex';

  setMensajeAsistente(MENSAJES_ASISTENTE.inicio);
}

function prepararBoton(clave) {
  const config = ACCIONES_BOTONES[clave];
  if (!config) return;

  mostrarSugerenciasPrincipales();

  if ("speechSynthesis" in window) {
    speechSynthesis.cancel();
  }
  clearTimeout(audioCheckTimer);
  ocultarAvisoIndicacion();
  ocultarAvisoAudioBloqueado();

  mostrarAvisoIndicacion(config.aviso);
  setMensajeAsistente(config.mensajeAsistente);
}

function agregar(texto, tipo) {
  ocultarBienvenida();

  const row = document.createElement('div');
  row.className = 'msg-row ' + tipo;

  const wrap = document.createElement('div');
  wrap.className = 'msg-content-wrap';

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.textContent = texto;
  wrap.appendChild(bubble);

  if (tipo === 'bot') {
    const actions = document.createElement('div');
    actions.className = 'msg-actions';

    const btnCopiar = document.createElement('button');
    btnCopiar.type = 'button';
    btnCopiar.className = 'action-btn';
    btnCopiar.textContent = '📋 Copiar';
    btnCopiar.onclick = () => {
      navigator.clipboard.writeText(texto);
      btnCopiar.textContent = '✓ Copiado';
      setTimeout(() => btnCopiar.textContent = '📋 Copiar', 1500);
    };

    actions.appendChild(btnCopiar);
    wrap.appendChild(actions);

    setMensajeAsistente(MENSAJES_ASISTENTE.respuesta);
  }

  row.appendChild(wrap);
  chat.appendChild(row);
  chatScroll.scrollTop = chatScroll.scrollHeight;
  return row;
}

function hablarUnMomento() {
  clearTimeout(audioCheckTimer);
  ocultarAvisoAudioBloqueado();

  if (!("speechSynthesis" in window)) {
    mostrarAvisoAudioBloqueado("Este navegador no soporta reproducción de audio.");
    return;
  }

  speechSynthesis.cancel();

  const u = new SpeechSynthesisUtterance(TEXTO_BUSCANDO);
  u.lang = 'es-PE';
  u.rate = 1;

  let inicioDetectado = false;

  u.onstart = () => {
    inicioDetectado = true;
    ocultarAvisoAudioBloqueado();
  };

  u.onerror = (e) => {
    if (!inicioDetectado) {
      const detalle = e?.error ? ` (${e.error})` : "";
      mostrarAvisoAudioBloqueado(`Audio bloqueado o no disponible${detalle}.`);
    }
  };

  try {
    speechSynthesis.speak(u);
  } catch (err) {
    mostrarAvisoAudioBloqueado("El navegador bloqueó la reproducción de audio.");
    return;
  }

  audioCheckTimer = setTimeout(() => {
    if (!inicioDetectado && !speechSynthesis.speaking && !speechSynthesis.pending) {
      mostrarAvisoAudioBloqueado("El navegador bloqueó o detuvo la reproducción de audio.");
    }
  }, 450);
}

window.addEventListener("DOMContentLoaded", () => {
  inicializarGestosZoom();
  setMensajeAsistente(MENSAJES_ASISTENTE.inicio);
});
