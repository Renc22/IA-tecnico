const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const app = express();

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

app.get('/', (req, res) => {
  res.send('Servidor activo');
});

app.get('/leer', (req, res) => {
  res.send('La ruta /leer funciona, pero solo con POST. Usa el HTML para probarla.');
});

app.post('/leer', async (req, res) => {
  try {
    const { imagen } = req.body;
    if (!imagen) {
      return res.status(400).json({ error: 'No llegó imagen' });
    }
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + process.env.OPENROUTER_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'qwen/qwen2.5-vl-72b-instruct:free',
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: 'Dame SOLO todos los números que ves en esta imagen, uno por línea, sin agregar nada más. Si un número está cortado, igual dame lo que ves. No confundas 0 con O, ni 1 con I. Quita espacios y guiones.' },
            { type: 'image_url', image_url: { url: imagen } }
          ]
        }]
      })
    });
    const data = await response.json();
    console.log('OpenRouter respondió:', JSON.stringify(data).slice(0, 500));
    if (!data.choices || !data.choices[0]) {
      return res.status(500).json({ error: 'OpenRouter no devolvió texto', detalle: data });
    }
    res.json({ texto: data.choices[0].message.content });
  } catch (e) {
    console.log('Error en /leer:', e.message);
    res.status(500).json({ error: e.message });
  }
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => console.log('Listo en puerto ' + PORT));
