/*! secret/drawings.js — canvas pictures: the germ, the little mites and what is inside the ball */

// Each picture gets a clear silhouette and a dark outline, so it reads on a bright brick and
// without color (shape first, color second). Causes are funny little characters, never
// something to be scared of. The ball pictures sit inside a clear glass sphere.

/** @typedef {"staph" | "mite" | "ointment" | "soap" | "vacuum"} Drawing */

const OUTLINE = "#2a1a10";

/**
 * Two eyes looking slightly up and to the side: makes a blob a character.
 * @param {CanvasRenderingContext2D} context
 */
const drawEyes = (context, centerX, centerY, spacing, radius) => {
	for (const side of [-1, 1]) {
		const x = centerX + side * spacing;
		context.fillStyle = "#ffffff";
		context.beginPath();
		context.arc(x, centerY, radius, 0, Math.PI * 2);
		context.fill();
		context.lineWidth = radius * 0.25;
		context.strokeStyle = OUTLINE;
		context.stroke();
		context.fillStyle = OUTLINE;
		context.beginPath();
		context.arc(x + radius * 0.25, centerY - radius * 0.15, radius * 0.5, 0, Math.PI * 2);
		context.fill();
	}
};

/** @param {CanvasRenderingContext2D} context */
const fillOutlinedCircle = (context, x, y, radius, fill, lineWidth) => {
	context.beginPath();
	context.arc(x, y, radius, 0, Math.PI * 2);
	context.fillStyle = fill;
	context.fill();
	context.lineWidth = lineWidth;
	context.strokeStyle = OUTLINE;
	context.stroke();
};

/**
 * ぶどうきゅうきん: a bunch of yellow grapes (Staphylococcus aureus clusters like grapes, hence the name).
 * @param {CanvasRenderingContext2D} context
 */
const drawStaph = (context, size) => {
	const unit = size / 128;
	// Few, big grapes with a thick outline: it has to read at brick size on a yellow brick.
	const grapes = [
		[42, 36],
		[86, 36],
		[64, 30],
		[30, 64],
		[98, 64],
		[64, 64],
		[42, 92],
		[86, 92],
		[64, 104],
	];
	for (const [x, y] of grapes) {
		fillOutlinedCircle(context, x * unit, y * unit, 19 * unit, "#ffcf33", 5 * unit);
		context.fillStyle = "rgba(255, 255, 255, .8)";
		context.beginPath();
		context.arc((x - 6) * unit, (y - 6) * unit, 5 * unit, 0, Math.PI * 2);
		context.fill();
	}
	drawEyes(context, 64 * unit, 64 * unit, 15 * unit, 12 * unit);
};

/**
 * ダニ (a little house dust mite) seen from above, like under a microscope: an oval body,
 * mouthparts in front, four pairs of jointed legs (the front two reach forward, the back two
 * backward) and long hairs at the rear. No eyes: house dust mites have none.
 * @param {CanvasRenderingContext2D} context
 */
const drawMite = (context, size) => {
	const unit = size / 128;
	const leg = (side, rootY, kneeX, kneeY, tipX, tipY) => {
		context.beginPath();
		context.moveTo(64 * unit + side * 18 * unit, rootY * unit);
		context.lineTo(64 * unit + side * kneeX * unit, kneeY * unit);
		context.lineTo(64 * unit + side * tipX * unit, tipY * unit);
		context.stroke();
	};
	context.lineCap = "round";
	context.lineJoin = "round";
	// Hairs first, so the body covers their roots.
	context.strokeStyle = "rgba(90, 60, 30, .8)";
	context.lineWidth = 2 * unit;
	for (const [x, y] of [
		[-30, 122],
		[-12, 126],
		[12, 126],
		[30, 122],
		[-44, 96],
		[44, 96],
	]) {
		context.beginPath();
		context.moveTo(64 * unit + x * 0.3 * unit, 92 * unit);
		context.lineTo(64 * unit + x * unit, y * unit);
		context.stroke();
	}
	context.strokeStyle = "#7a4a22";
	context.lineWidth = 7 * unit;
	for (const side of [-1, 1]) {
		leg(side, 44, 40, 30, 50, 14); // front pairs reach forward
		leg(side, 52, 46, 44, 58, 34);
		leg(side, 74, 46, 84, 58, 98); // back pairs reach backward
		leg(side, 82, 40, 98, 48, 116);
	}
	// Mouthparts
	context.beginPath();
	context.ellipse(64 * unit, 30 * unit, 10 * unit, 13 * unit, 0, 0, Math.PI * 2);
	context.fillStyle = "#9c6a3a";
	context.fill();
	context.lineWidth = 4 * unit;
	context.strokeStyle = OUTLINE;
	context.stroke();
	// Body: a pale, slightly see-through oval with the darker gut showing through.
	context.beginPath();
	context.ellipse(64 * unit, 66 * unit, 27 * unit, 33 * unit, 0, 0, Math.PI * 2);
	context.fillStyle = "#e9cfa0";
	context.fill();
	context.lineWidth = 5 * unit;
	context.stroke();
	context.beginPath();
	context.ellipse(64 * unit, 70 * unit, 12 * unit, 15 * unit, 0, 0, Math.PI * 2);
	context.fillStyle = "rgba(122, 74, 34, .55)";
	context.fill();
};

/**
 * Ointment: a tube squeezing out a fat white dollop.
 * @param {CanvasRenderingContext2D} context
 */
const drawOintment = (context, size) => {
	const unit = size / 128;
	context.save();
	context.translate(60 * unit, 70 * unit);
	context.rotate(-0.6);
	// Tube body with a crimped end
	context.beginPath();
	context.moveTo(-14 * unit, -10 * unit);
	context.lineTo(14 * unit, -10 * unit);
	context.lineTo(20 * unit, 44 * unit);
	context.lineTo(-20 * unit, 44 * unit);
	context.closePath();
	context.fillStyle = "#c9dcf2"; // not pure white, so it stands apart from the white dollop
	context.fill();
	context.lineWidth = 5 * unit;
	context.strokeStyle = OUTLINE;
	context.stroke();
	context.fillStyle = "#2f7fe0";
	context.fillRect(-16 * unit, 10 * unit, 32 * unit, 14 * unit);
	context.fillStyle = OUTLINE;
	context.fillRect(-21 * unit, 42 * unit, 42 * unit, 6 * unit);
	// Cap
	context.beginPath();
	context.rect(-8 * unit, -24 * unit, 16 * unit, 14 * unit);
	context.fillStyle = "#4da3ff";
	context.fill();
	context.stroke();
	context.restore();
	// The dollop: a thick swirl of white ointment
	context.lineWidth = 4 * unit;
	context.strokeStyle = OUTLINE;
	for (const [x, y, radius] of [
		[84, 38, 16],
		[96, 26, 11],
		[74, 30, 10],
	]) {
		fillOutlinedCircle(context, x * unit, y * unit, radius * unit, "#ffffff", 4 * unit);
	}
	context.fillStyle = "rgba(180, 200, 255, .7)";
	context.beginPath();
	context.arc(80 * unit, 34 * unit, 4 * unit, 0, Math.PI * 2);
	context.fill();
};

/**
 * Soap: a rounded bar with foam bubbles on top.
 * @param {CanvasRenderingContext2D} context
 */
const drawSoap = (context, size) => {
	const unit = size / 128;
	context.beginPath();
	context.roundRect(22 * unit, 58 * unit, 84 * unit, 46 * unit, 18 * unit);
	context.fillStyle = "#ff9ec8";
	context.fill();
	context.lineWidth = 5 * unit;
	context.strokeStyle = OUTLINE;
	context.stroke();
	context.fillStyle = "rgba(255, 255, 255, .7)";
	context.beginPath();
	context.roundRect(32 * unit, 66 * unit, 40 * unit, 10 * unit, 5 * unit);
	context.fill();
	for (const [x, y, radius] of [
		[40, 50, 14],
		[62, 42, 18],
		[86, 48, 13],
		[100, 30, 9],
		[30, 30, 8],
	]) {
		fillOutlinedCircle(context, x * unit, y * unit, radius * unit, "rgba(225, 245, 255, .95)", 3 * unit);
		context.fillStyle = "#ffffff";
		context.beginPath();
		context.arc((x - radius * 0.35) * unit, (y - radius * 0.35) * unit, radius * 0.25 * unit, 0, Math.PI * 2);
		context.fill();
	}
};

/**
 * Vacuum cleaner: a round canister on wheels with a hose and a floor nozzle.
 * @param {CanvasRenderingContext2D} context
 */
const drawVacuum = (context, size) => {
	const unit = size / 128;
	context.lineCap = "round";
	context.lineJoin = "round";
	// Hose
	context.beginPath();
	context.moveTo(88 * unit, 66 * unit);
	context.bezierCurveTo(116 * unit, 50 * unit, 112 * unit, 20 * unit, 84 * unit, 22 * unit);
	context.lineTo(52 * unit, 30 * unit);
	context.strokeStyle = OUTLINE;
	context.lineWidth = 12 * unit;
	context.stroke();
	context.strokeStyle = "#8a93a6";
	context.lineWidth = 6 * unit;
	context.stroke();
	// Wand and floor nozzle
	context.beginPath();
	context.moveTo(52 * unit, 30 * unit);
	context.lineTo(26 * unit, 92 * unit);
	context.strokeStyle = OUTLINE;
	context.lineWidth = 9 * unit;
	context.stroke();
	context.strokeStyle = "#c9ced8";
	context.lineWidth = 4 * unit;
	context.stroke();
	context.beginPath();
	context.roundRect(8 * unit, 90 * unit, 34 * unit, 12 * unit, 4 * unit);
	context.fillStyle = "#3d4454";
	context.fill();
	context.lineWidth = 3 * unit;
	context.strokeStyle = OUTLINE;
	context.stroke();
	// Canister
	context.beginPath();
	context.ellipse(78 * unit, 80 * unit, 30 * unit, 24 * unit, 0, 0, Math.PI * 2);
	context.fillStyle = "#ff6b5a";
	context.fill();
	context.lineWidth = 5 * unit;
	context.stroke();
	context.fillStyle = "rgba(255, 255, 255, .6)";
	context.beginPath();
	context.ellipse(70 * unit, 70 * unit, 12 * unit, 6 * unit, -0.4, 0, Math.PI * 2);
	context.fill();
	for (const x of [60, 96]) {
		fillOutlinedCircle(context, x * unit, 104 * unit, 7 * unit, "#3d4454", 3 * unit);
	}
};

/** @type {Record<Drawing, (context: CanvasRenderingContext2D, size: number) => void>} */
const DRAWINGS = { staph: drawStaph, mite: drawMite, ointment: drawOintment, soap: drawSoap, vacuum: drawVacuum };

/**
 * Draws a picture into a square canvas context.
 * @param {CanvasRenderingContext2D} context
 * @param {number} size
 * @param {Drawing} drawing
 */
export const drawPicture = (context, size, drawing) => {
	context.save();
	DRAWINGS[drawing](context, size);
	context.restore();
};
