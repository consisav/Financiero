# Imágenes de portada de los módulos

Una imagen horizontal (16:9, 1920 px de ancho o más) por módulo. Guardar cada una con el nombre indicado en `web/img/portadas/`.
Al texto de cada módulo se le agrega siempre el estilo común. El lado izquierdo queda libre para el título, y el letrero en blanco es para el logo de la empresa.

## Estilo común (agregar al final de cada texto)

> Semi-realistic high-end 3D render, cinematic soft daylight, realistic materials, shallow depth of field, clean corporate look, Latin American professionals, natural faces and hands. Wide 16:9 composition: all the action on the right two thirds; the left third is a bright, softly blurred, empty background for text. One blank white sign clearly visible and facing the camera, without any writing. No text, no letters, no numbers, no logos, no watermarks anywhere.

## Módulos

- **administracion.jpg** — Wide shot of a modern executive office with a glass wall and a city view. On the right side, a manager and two colleagues around a table review user access on a laptop, contracts and a tablet on the table; behind them, one large blank white sign on the wall, completely empty, high above their heads. Slate blue tones.
- **contabilidad.jpg** — Wide shot of an accounting office. On the right side, two accountants reconcile invoices and a ledger at a desk; one points at a monitor with plain bar charts and a pie chart without labels; calculator and neatly stacked binders on the desk. On the wall high above them, one large blank white sign, completely empty. Blue tones.
- **caja-bancos.jpg** — Wide shot of an elegant bank branch. On the right side, a cashier behind the counter counts banknotes for a businessperson; behind them an open round steel vault door with a warm glow; stacks of coins on the counter. High above the counter, one large blank white sign, completely empty. Indigo and gold tones.
- **facturacion.jpg** — Wide shot of a modern store checkout. On the right side, a smiling cashier hands a paper receipt to a customer carrying shopping bags; touch point of sale screen and card reader on the counter; product shelves behind. High above the counter, one large blank white sign, completely empty. Green tones.
- **compras.jpg** — Purchasing officer with a tablet checking boxes against an order at a warehouse receiving dock while a supplier unloads pallets from an open truck; checklist clipboard in the foreground. Blank white sign above the dock door. Cyan tones.
- **inventarios.jpg** — Wide shot of a large bright warehouse with tall organized racks full of cardboard boxes. On the right side, a worker in a vest scans a box with a handheld barcode scanner, a yellow forklift carries a pallet in the aisle behind. Hanging from the ceiling high above them, one large blank white sign, completely empty. Warm amber tones.
- **activos-fijos.jpg** — Wide shot of a bright modern factory hall. On the right side, a technician attaches a small yellow tag to an industrial machine while a colleague registers it on a tablet; a white company car and computers on a desk are visible behind. On the wall high above them, one large blank white sign, completely empty. Olive green tones.
- **presupuesto-flujo.jpg** — Wide shot of a finance boardroom. On the right side, an analyst in a suit stands pointing at a large wall screen showing only plain green and red bars and one rising curve, without axes or labels; two seated executives at the right end of the table watch; stacks of coins with a small growing plant on the table. Above the screen, one large blank white sign on the wall. Rose and burgundy accents.
- **sat.jpg** — Wide shot of a modern office at dusk with a large window. On the right side, an accountant works on a laptop; glowing translucent document icons with green check marks fly from the laptop along light lines toward a neoclassical government building seen through the window. On the wall beside the window, high up, one large blank white sign, completely empty. Violet and blue tones.
- **nominas.jpg** — Human resources office. An HR specialist hands a pay envelope to an employee, with a diverse team of office staff and a worker in a safety helmet smiling behind; wall calendar without numbers and a monitor with employee profile cards. Blank white sign on the wall. Warm coral tones.
- **distribucion.jpg** — Wide shot of a distribution center at sunrise. On the right side, a white delivery truck seen from the side with a completely blank white cargo box; a driver in uniform checks a phone next to it while a worker loads boxes with a hand truck; glowing route lines with map pins float over the city skyline behind. Blue tones.
- **comercio.jpg** — Wide shot of a busy container port at golden hour. On the right side, a cargo ship with colorful containers unloaded by gantry cranes, an airplane taking off in the sky; in the foreground a customs broker holds a tablet next to one plain white shipping container seen from the side, completely blank. Turquoise tones.
- **hospital.jpg** — Wide shot of a modern hospital lobby. On the right side, a doctor and a nurse review a patient chart on a tablet; a receptionist admits a patient at the reception desk; an ambulance is visible through the glass doors. On the wall high above the reception, one large blank white sign, completely empty. White tones with subtle red accents.
- **clinicas.jpg** — Wide shot of a bright medical consulting room. On the right side, a doctor with a stethoscope explains results to a patient at a desk, a monitor shows an abstract heart curve; examination bed and medicine cabinet behind. On the wall high above them, one large blank white sign, completely empty. Soft green tones.
- **odontologia.jpg** — Wide shot of a modern dental clinic. On the right side, a dentist with mask and gloves attends a relaxed patient lying in a dental chair under an overhead lamp; a screen shows a dental X-ray; instruments tray. On the wall high above them, one large blank white sign, completely empty. Light blue tones.

## Cómo se hicieron

Compras y Nóminas usan el estilo común de arriba. Las otras 13 se generaron gratis en AI Horde (modelo Z-Image-Turbo, 1344 × 768, 9 pasos, CFG 1), se recortaron a 16:9 y llevan este final:

> Photorealistic corporate photography, cinematic soft daylight, realistic materials, clean professional look, Latin American professionals, natural faces and hands. All people and objects are on the right side of the frame; the left third of the image is a bright, empty, softly blurred background with nobody in it. No text, no letters, no numbers, no logos, no watermarks.

La posición del logo de cada imagen está en `FOTOS`, en `web/js/portadas.js`.
