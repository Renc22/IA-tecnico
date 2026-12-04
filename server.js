const express = require('express');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

const app = express();

const ARTIFACTS_DIR = process.env.ARTIFACTS_DIR || '/tmp/artifacts';
fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

app.use(express.json());
app.use(express.static(__dirname));
app.use('/artifacts', express.static(ARTIFACTS_DIR));

const MODELOS_OPENROUTER = [
  "google/gemma-4-26b-a4b-it:free",
  "openrouter/free"
];

const MODELOS_VISION_OPENROUTER = [
  "google/gemma-4-26b-a4b-it:free",
  "openrouter/free"
];

async function consultarOpenRouter(apiKey, systemPrompt, userPrompt) {
  for (const modelo of MODELOS_OPENROUTER) {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
        "HTTP-Referer": "https://ia-tecnico-2.onrender.com",
        "X-Title": "IA - UNIX"
      },
      body: JSON.stringify({
        model: modelo,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        temperature: 0.15
      })
    });

    const data = await r.json();

    if (r.ok && data?.choices?.[0]?.message?.content) {
      return {
        ok: true,
        status: 200,
        texto: data.choices[0].message.content
      };
    }

    const msg = data?.error?.message || "";
    const reintentable =
      r.status === 429 ||
      r.status === 502 ||
      r.status === 503 ||
      /rate|overloaded|unavailable|capacity|busy/i.test(msg);

    if (!reintentable) {
      return {
        ok: false,
        status: r.status || 500,
        mensaje: msg || "Error al consultar OpenRouter"
      };
    }
  }

  return {
    ok: false,
    status: 503,
    mensaje: "Sistemas saturados en este momento. Reintenta en unos segundos."
  };
}

async function consultarOpenRouterVision(apiKey, systemPrompt, textoUsuario, dataUrlImagen) {
  for (const modelo of MODELOS_VISION_OPENROUTER) {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
        "HTTP-Referer": "https://ia-tecnico-2.onrender.com",
        "X-Title": "IA - UNIX"
      },
      body: JSON.stringify({
        model: modelo,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: textoUsuario },
              { type: "image_url", image_url: { url: dataUrlImagen } }
            ]
          }
        ],
        temperature: 0.1
      })
    });

    const data = await r.json();

    if (r.ok && data?.choices?.[0]?.message?.content) {
      return {
        ok: true,
        status: 200,
        texto: data.choices[0].message.content.trim()
      };
    }

    const msg = data?.error?.message || "";
    const reintentable =
      r.status === 429 ||
      r.status === 502 ||
      r.status === 503 ||
      /rate|overloaded|unavailable|capacity|busy|vision|image|multimodal/i.test(msg);

    if (!reintentable) {
      return {
        ok: false,
        status: r.status || 500,
        mensaje: msg || "Error al analizar la imagen en OpenRouter"
      };
    }
  }

  return {
    ok: false,
    status: 503,
    mensaje: "Modelos de visión saturados en este momento. Reintenta en unos segundos."
  };
}

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.post('/api/buscar-ot', (req, res) => {
  const ot = String(req.body?.ot || '').replace(/[^0-9]/g, '').slice(0, 8);
  if (ot.length !== 8) {
    return res.status(400).json({ detail: 'El número de OT debe tener 8 dígitos.' });
  }

  const scriptPath = path.join(__dirname, 'buscar_ot.py');

  execFile(
    'python3',
    [scriptPath, ot],
    {
      env: { ...process.env, ARTIFACTS_DIR },
      timeout: 90000
    },
    (err, stdout, stderr) => {
      if (err) {
        return res.status(500).json({
          detail: (stderr || '').trim() || err.message || 'Error al consultar OT en Pi3.'
        });
      }

      try {
        const lines = String(stdout || '').trim().split('\n');
        const lastLine = lines[lines.length - 1];
        const parsed = JSON.parse(lastLine);
        return res.json(parsed);
      } catch (parseErr) {
        return res.status(500).json({
          detail: 'No se pudo interpretar la respuesta de buscar_ot.py.'
        });
      }
    }
  );
});

app.post('/api/extraer-ot', async (req, res) => {
  try {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: { message: "Falta OPENROUTER_API_KEY en Render" } });
    }

    const nombreArchivo = path.basename(String(req.body?.artifact || ""));
    if (!nombreArchivo || !/^[a-zA-Z0-9._-]+$/.test(nombreArchivo)) {
      return res.status(400).json({ error: { message: "Nombre de artifact inválido." } });
    }

    const rutaImagen = path.join(ARTIFACTS_DIR, nombreArchivo);
    if (!fs.existsSync(rutaImagen)) {
      return res.status(404).json({ error: { message: "No se encontró la captura en el servidor." } });
    }

    const ext = path.extname(nombreArchivo).toLowerCase();
    const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/png";
    const base64 = fs.readFileSync(rutaImagen).toString("base64");
    const dataUrlImagen = `data:${mime};base64,${base64}`;

    const systemPrompt = `Eres un extractor de datos para IA - UNIX.
Analiza la captura del modal de Pi3 y extrae ÚNICAMENTE los datos visibles en la imagen (como códigos, números de OT/orden, serie/modelo POS, nombres de comercio, direcciones, estados, técnicos o fechas).
Reglas estrictas:
- Responde SIEMPRE en español y ÚNICAMENTE en formato de lista (líneas iniciadas con "- ").
- NO inventes ni completes datos que no se vean con claridad.
- Si un campo no aparece o es ilegible, no lo incluyas.
- Si no se puede leer ningún dato útil, responde solo: "- No se pudieron leer datos claros en la captura."`;

    const resultado = await consultarOpenRouterVision(
      apiKey,
      systemPrompt,
      "Extrae en lista todos los códigos, nombres y datos relevantes visibles en esta captura de OT.",
      dataUrlImagen
    );

    if (!resultado.ok) {
      return res.status(resultado.status).json({ error: { message: resultado.mensaje } });
    }

    return res.json({ ok: true, lista: resultado.texto });
  } catch (err) {
    return res.status(500).json({ error: { message: "Error al extraer datos: " + err.message } });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: { message: "Falta OPENROUTER_API_KEY en Render" } });
    }

    const { pregunta, datos } = req.body || {};
    const contexto = Array.isArray(datos) && datos.length
      ? JSON.stringify(datos.slice(0, 5))
      : "No hay registros en Supabase para esa consulta.";

    const systemPrompt = `Eres IA - UNIX, asistente técnico de campo para terminales POS en Perú.
Responde SIEMPRE en español claro, directo y práctico. Nunca uses inglés.
Usa ÚNICAMENTE la información presente en DATOS SUPABASE. NO inventes pasos, menús, errores ni versiones que no estén en los datos.

Si DATOS SUPABASE indica que no hay registros:
Di brevemente que no hay información registrada para esa consulta en Supabase y pide precisar el error, comercio, entidad, modelo POS o tipo de consulta.

Si SÍ hay registros relevantes, responde ÚNICAMENTE con estas dos secciones y sin saludos ni introducciones:

💡 SOLUCIÓN PASO A PASO:
[Pasos o información concreta basada en los registros]

📝 OBSERVACIONES:
[Observaciones, advertencias o detalles clave del registro, o "Ninguna"]`;

    const userPrompt = `DATOS SUPABASE (tabla soluciones): ${contexto}
CONSULTA DEL TÉCNICO: ${pregunta}`;

    const resultado = await consultarOpenRouter(apiKey, systemPrompt, userPrompt);

    if (!resultado.ok) {
      return res.status(resultado.status).json({
        error: { message: resultado.mensaje }
      });
    }

    return res.json({
      candidates: [{ content: { parts: [{ text: resultado.texto }] } }]
    });
  } catch (err) {
    return res.status(500).json({ error: { message: "Error servidor: " + err.message } });
  }
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => console.log(`Servidor listo en puerto ${PORT}`));
        
