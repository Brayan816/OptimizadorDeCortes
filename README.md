# Optimizador de Cortes 2D

Aplicación web para planificar y optimizar el corte de piezas rectangulares sobre **N tableros** y **N piezas**, minimizando el desperdicio y respetando el **grosor de corte** (kerf), la **rotación opcional**, el **recorte mínimo aprovechable** y el **tipo de corte por pieza**.

## Características principales

- **Múltiples tableros y piezas (`N × N`)**: Agrega la cantidad de tableros (distintas medidas y stock) y piezas que necesites.
- **Dos tipos de corte por pieza**:
  - **Corte Recto (`recto`)**: Corte guillotina estándar de borde a borde.
  - **Corte Exacto (`exacto`)**: Corte de precisión con prioridad en las estrategias de ubicación e identificación visual en el plano y la leyenda.
- **Parámetros configurables**:
  - Unidad de medida (`mm` o `in` con conversión automática).
  - Grosor de corte (kerf).
  - Recorte mínimo aprovechable (resalta sobrantes reutilizables en el tablero).
  - Precio por m² para estimación rápida de costo.
- **Motor de optimización 2D guillotina**: Evalúa múltiples estrategias de ordenamiento, ajuste (`BAF`, `BSSF`, `BLSF`) y división (`SHORTER_LEFTOVER`, `HORIZONTAL`, `VERTICAL`) para elegir el plan con mayor aprovechamiento.
- **Visualización interactiva SVG**: Plano por cada tablero con líneas de corte, sobrantes aprovechables, leyenda por color y tooltip con medidas y coordenadas exactas `(X, Y)`.
- **Persistencia e impresión**: Guarda automáticamente tu trabajo en `localStorage` e incluye estilos listos para imprimir el plan de corte.

## Estructura del proyecto

```text
OptimizadorDeCortes/
├── index.html          # Interfaz principal y paneles de entrada/resultados
├── styles.css          # Tema oscuro e estilos de impresión
├── js/
│   ├── app.js          # Estado, conversión de unidades, eventos y KPIs
│   ├── optimizer.js    # Algoritmo 2D guillotina con kerf y tipos de corte
│   └── renderer.js     # Renderizador SVG de tableros y tooltips
└── README.md
```

## Cómo ejecutar en local

> Debido a que el proyecto usa módulos ES (`type="module"`), debe abrirse desde un servidor HTTP local y no directamente con `file://`.

```powershell
cd C:\Users\Brayan\Documents\GitHub\OptimizadorDeCortes
py -m http.server 8123
```

Luego abre `http://localhost:8123` en tu navegador.

También puedes abrirlo con la extensión **Live Server** de VS Code haciendo clic en **Go Live** sobre `index.html`.

## Despliegue en VPS (Nginx)

1. Clona el repositorio en tu servidor:
   ```bash
   sudo mkdir -p /var/www/optimizador-cortes
   sudo chown -R $USER:$USER /var/www/optimizador-cortes
   git clone https://github.com/Brayan816/OptimizadorDeCortes.git /var/www/optimizador-cortes
   ```

2. Configura un bloque `server` en Nginx apuntando a `/var/www/optimizador-cortes` con `index index.html;`.

3. Recarga Nginx:
   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```
