# Harmonic Visualizer

Aplicação interativa para explorar relações entre notas, escalas, acordes, frequências e formas de onda.

## Requisitos

- Node.js 18 ou superior

## Desenvolvimento

```bash
npm install
npm run dev
```

A aplicação abre em `http://localhost:3000`.

## Recursos atuais

- **01 · Pulso & Frequência (`1 Hz` a `1000 Hz`)**: Cursor logarítmico interativo dividido entre **RITMO** (`< 20 Hz`, emitindo batidas rítmicas individuais) e **NOTA** (`>= 20 Hz`, emitindo a frequência contínua via Web Audio API em tempo real), com onda dourada preenchida.
- **02 · Polirritmia 2D (Curva de Harmonia)**: Combinação de duas frequências (`↕` vertical e `↔` horizontal, ex: `200 Hz × 300 Hz`) revelando o fator multiplicador (`× 100`) e a curva de Lissajous da consonância.
- **03 · Acorde no Teclado (`Acorde = Polirritmia`)**: Teclado interativo onde clicar nas teclas (`DÓ`, `MI`, `SOL`, etc.) combina múltiplos eixos de frequência (`X`, `Y`, `Z`) na figura harmônica tridimensional.
- **04 · Ciclo Poligonal (`4 : 5 : 6`)**: Representação geométrica do tempo com polígonos regulares inscritos (quadrado, pentágono, hexágono...) cujos vértices pulsam nas subdivisões de cada nota ao longo de um ciclo fundamental.
