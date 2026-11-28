# Consultoría de Gestión Empresarial

## Profesionalización de empresas mediante planificación estrategica y aplicación de herramientas de mejora continua.

Ayudamos a empresas a **profesionalizar su gestión** 

Usted nota que en su día a día no le alanzan las horas de trabajo y siempre tiene que "apagar incendios nuevos?"

1. Auditoria de administración contable y de operacion de su empresa sin cargo.
2. Diagnóstico preliminar sobre el estado actual, cuello de botella de crecimiento y propuesta de proyecto para cumplir objetivos anuales.
3. Acompañamos tu completo proceso de transformación.

Nuestro enfoque combina **digitalización, estructuración del area contable interna, control de gestión e ingeniería en calidad** para lograr registrar tus orocesos, usar Inteligencia Artificial para mejorarlos, realizar tableros de control interactivos Business Intelligence y tomar decisiones basadas en datos.

### ¿Qué problema resolvemos?

Muchas empresas crecen sin un desarrollo planificado. La información queda dispersa, los procesos dependen de personas, las tareas se realizan manualmente y resulta difícil conocer con precisión qué está funcionando y qué debe mejorar.

Nuestra propuesta es acompañar ese proceso de transformación:

**Ordenar → Digitalizar → Medir → Analizar → Mejorar**

### Áreas de trabajo

* Analisis de costos y control de gestión.
* Digitalización de procesos administrativos y operativos.
* Analisis de datos. Indicadores y tableros de gestión.
* Toma de desiciones basadas en datos.

### Objetivo

Construir empresas **más ordenadas, medibles y eficientes**, donde la información deje de ser solamente un registro y se convierta en una herramienta para gestionar y mejorar.

---

**Gestión + Digitalización + Datos + Mejora Continua**

---

## Cómo está armado el sitio

Landing estática (`index.html`, `styles.css`, `js/`, `assets/`), sin build, más un backend chico (`server/`) para el panel.

```
admin.html/.js/.css  panel (/admin.html): métricas de 30 días y videos del carrusel
metricas.js          manda eventos anónimos (visita, clic a WhatsApp, clic a una nota) a /api/metrics
server/              Node/Express: login, métricas y videos (/api/*). Pruebas: cd server && npm install && npm test
Dockerfile           imagen del backend (la web estática no va en la imagen)
```

## Publicación

Publicado en `https://gestion.plexi.com.ar/`, en el droplet, detrás de Caddy. Caddy sirve la web desde el clon
`/home/deploy/plexigestion` y solo le manda `/api/*` al contenedor `plexigestion` (puerto 3007), definido en el
repo plexipedidos.

- Cada cambio: `python deploy_plexigestion_nyc1.py "mensaje"` (carpeta `12 pyth commitero`).
- Primera vez del panel: `python setup_plexigestion_backend_nyc1.py` (pide la contraseña; `--cambiar-clave` para cambiarla).
- Usuario y hash de la contraseña viven en `/home/deploy/plexigestion.env` del droplet, nunca en el repo.

## Videos del carrusel

Desde el panel, solapa **Videos**: se pega el link de YouTube (Shorts, `youtu.be` o el normal). Máximo 30.

- Mientras nadie guarde un cambio, o si el backend no responde, la web muestra los videos de `index.html`. Esa
  lista es también la semilla del panel (`server/lib/seed-videos.json`): hay una prueba que exige que coincidan.
- Desde el primer cambio, van los videos del panel y después las notas de prensa de `index.html`.
- La lista y las métricas viven en el volumen `plexigestion_data` del droplet.
