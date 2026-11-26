/*! secret/stages.js — stages, causes and items for the hidden atopic dermatitis breakout */

// The three stages are the three pillars of atopic dermatitis care: medicine, skin care and
// dealing with the things that make it worse (ERCA "小児アトピー性皮膚炎ハンドブック" Q08).
// Every cause on a brick is one the child can act on. Foods (they invite needless elimination
// diets), pets themselves and anything scary are left out on purpose.

/**
 * Power-up items: each one is a good habit. Texts are kept short and in kana for children.
 * A stage may show an item differently (`Stage.itemLooks`) where the default would not fit its ball.
 *
 * @typedef {"multiBall" | "wide" | "guard" | "beam" | "life"} ItemType
 * @typedef {{ emoji: string, label: string, color: number }} ItemLook
 * @type {Record<ItemType, ItemLook>}
 */
export const ITEMS = {
	// 🧼 rather than 🫧: the bubbles emoji (2021) is missing on older systems such as Windows 10.
	multiBall: { emoji: "🧼", label: "あわあわ！", color: 0xbfefff }, // lather the soap well (Q17)
	wide: { emoji: "🙌", label: "てのひら 2まいぶん！", color: 0x7dff9b }, // one fingertip unit covers two adult palms (Q13)
	guard: { emoji: "💧", label: "ほしつ バリア！", color: 0x66ccff }, // moisturize right after the bath (Q17)
	beam: { emoji: "🧴", label: "ぬりぐすり たっぷり！", color: 0xfff1d6 }, // put it on thickly, don't rub it thin (Q12)
	life: { emoji: "🛌", label: "はやね 1UP！", color: 0xff99bb }, // early to bed (Q26)
};

/** @type {ItemType[]} */
export const ITEM_TYPES = /** @type {ItemType[]} */ (Object.keys(ITEMS));

/** @type {Record<string, ItemType>} */
export const ICE_BRICK_ITEMS = {
	M: "multiBall",
	W: "wide",
	G: "guard",
	B: "beam",
	L: "life",
};

/**
 * Causes shown on breakable bricks. A cause is either an emoji or a picture drawn by
 * drawings.js (there is no emoji for these). `hue` colors the glass of the brick,
 * so causes differ in shape *and* color.
 *
 * @typedef {"fire" | "sweat" | "staph"} CauseType
 * @type {Record<CauseType, { emoji?: string, drawing?: "staph", hue: number, saturation: number }>}
 */
export const CAUSES = {
	fire: { emoji: "🔥", hue: 0.02, saturation: 0.95 }, // かゆかゆ火: the inflammation
	sweat: { emoji: "💦", hue: 0.55, saturation: 0.8 },
	staph: { drawing: "staph", hue: 0.14, saturation: 0.95 }, // ぶどうきゅうきん: Staphylococcus aureus
};

/** Number of brick rows above the paddle. */
export const ROW_COUNT = 9;

/**
 * Rows a bounce off the paddle reaches easily. The ball leaves the paddle at 14 units/s under
 * a gravity of 11, so it peaks about 8.9·cos²θ above the paddle: row 2 needs a bounce within
 * about 34° of vertical, rows 5 and 6 are always in reach. Everything that must be cleared
 * (and everything that appears during play) is kept in these rows.
 */
export const PLAYABLE_ROWS = { top: 2, bottom: 6 };

/**
 * @typedef {"ointment" | "soap" | "vacuum"} BallLook
 * @typedef {{
 *   name: string,
 *   hint: string,
 *   lesson: string,
 *   ball: BallLook,
 *   layout: string[],
 *   causes: CauseType[],
 *   armored?: { cause: CauseType, firstHit: string, broken: string },
 *   hiddenFire?: { chance: number, relightSeconds: number },
 *   multiplying?: { cause: CauseType, intervalSeconds: number, maxPerWave: number, maxAlive: number, inflameChance: number },
 *   boss?: { hitPoints: number, itemIntervalSeconds: [number, number] },
 *   itemTypes?: ItemType[],
 *   itemLooks?: Partial<Record<ItemType, Partial<ItemLook>>>,
 *   theme: { background: string, panel: number, scenery: number, cell: number },
 *   tempo: number,
 *   rootNote: number,
 * }} Stage
 *
 * `layout`: ROW_COUNT rows (top → bottom), one cell = one world unit. Stages 1 and 2 are
 * cleared by clearing every cause, so they are about one screen wide.
 *
 * Brick legend:
 *   .  empty
 *   n  cause (1 hit)
 *   a  armored cause (2 hits: the stage's two-step care)
 *   s  scenery (unbreakable skin texture)
 *   r  soap bubble (unbreakable, bobs up and down)
 *   M W G B L  ice brick holding an item (multiBall / wide / guard / beam / life)
 *   ?  ice brick holding a random item
 *
 * @type {Stage[]}
 */
export const STAGES = [
	{
		name: "STAGE 1 · くすり",
		hint: "🔥 かゆかゆ火を ぜんぶ けそう",
		// The tapering off is always decided with the doctor (Q11), so "don't stop" never reads as "forever".
		lesson: "ぬりぐすりは たっぷり のせる\nきれいに なっても すぐ やめない\nへらしかたは おいしゃさんと きめよう",
		ball: "ointment",
		layout: [
			"....................",
			"....................",
			"...nnnn......nnnn...",
			"..nnWnnn....nnnBnn..",
			"..nnnnnn.aa.nnnnnn..",
			"....s....nn....s....",
			".....n?n....nLn.....",
			"....................",
			"....................",
		],
		causes: ["fire"],
		// A thick, bumpy patch: thin ointment doesn't reach the top (Q12).
		armored: { cause: "fire", firstHit: "もっと たっぷり！", broken: "とどいた！" },
		// 【かくれ炎症の確率】 / 【燃え戻り時間】: a fire that looks gone can still smoulder under the skin
		// and flare up again, so keep going after it looks clear (Q04, Q11).
		hiddenFire: { chance: 0.3, relightSeconds: 8 },
		// The ball is ointment already: more of it, rather than soap bubbles.
		itemLooks: { multiBall: { emoji: "🧴", label: "ぬりぐすり もう1こ！" }, beam: { emoji: "👆", label: "ゆびの だい1かんせつ まで たっぷり！" } }, // one fingertip unit (Q13)
		theme: { background: "radial-gradient(ellipse at 50% 30%, rgba(92, 46, 32, .88), rgba(22, 9, 6, .94))", panel: 0x5a2a1c, scenery: 0xe8a882, cell: 0xffb38a },
		tempo: 112,
		rootNote: 57, // A3
	},
	{
		name: "STAGE 2 · スキンケア",
		hint: "🧼 ぶどうきゅうきんと あせを ぜんぶ あらおう",
		lesson: "あわで もみあらい・しわも のばして\nあせを かいたら シャワー・すぐ ほしつ",
		ball: "soap",
		layout: [
			"....................",
			"....................",
			"....nnn......nnn....",
			"...nnMnn....nnGnn...",
			"....nnn..aa..nnn....",
			".r.......nn.......r.",
			"......nn.Bn..nn.....",
			"....................",
			"....................",
		],
		causes: ["staph", "staph", "sweat"],
		// Germs hide in the creases of elbows and knees (Q17).
		armored: { cause: "staph", firstHit: "しわを のばして…", broken: "しわの おくまで！" },
		// 【ぶんれつ間隔】: Staphylococcus aureus grows the longer it is left (Q15), and
		// 【炎症を出す確率】: sometimes it sets off inflammation (a fire) next to it instead.
		// 【菌の上限】: they keep growing all through the stage, but stop while this many are on the skin,
		// so they can never get out of hand.
		multiplying: { cause: "staph", intervalSeconds: 4, maxPerWave: 6, maxAlive: 30, inflameChance: 0.35 },
		itemLooks: { beam: { label: "あらったら すぐ ぬる！" } },
		theme: { background: "radial-gradient(ellipse at 50% 30%, rgba(14, 58, 88, .88), rgba(3, 12, 22, .94))", panel: 0x14405c, scenery: 0xe8b896, cell: 0x8fe0ff },
		tempo: 124,
		rootNote: 60, // C4
	},
	{
		name: "STAGE 3 · あっかよういん",
		hint: "🏠 そうじきで ダニ大王を やっつけよう",
		lesson: "ダニは ふとんに おおい\nほして そうじきで ゆっくり すいとろう",
		ball: "vacuum",
		layout: Array.from({ length: ROW_COUNT }, () => ".".repeat(20)),
		causes: [],
		// The mite king sits at the top and scatters little mites; the vacuum sucks up the ones that come near.
		boss: { hitPoints: 8, itemIntervalSeconds: [7, 11] },
		itemTypes: ["multiBall", "wide", "guard", "beam", "life"],
		itemLooks: {
			multiBall: { emoji: "🌀", label: "そうじき もう1だい！" },
			wide: { emoji: "☀️", label: "ふとんを ほした！" }, // dry the futon first (Q21)
			beam: { emoji: "💨", label: "まどを あけて かんき！", color: 0xe6fbff }, // open two windows (Q21, Q23)
		},
		theme: { background: "radial-gradient(ellipse at 50% 30%, rgba(40, 26, 70, .88), rgba(8, 5, 16, .94))", panel: 0x2e1f55, scenery: 0xb0835a, cell: 0xffd9a0 },
		tempo: 136,
		rootNote: 62, // D4
	},
];

/**
 * Checks the layout of a stage and returns it.
 * Throws if it is malformed, so mistakes show up as soon as the stage is built.
 *
 * @param {Stage} stage
 * @returns {{ rows: string[], width: number }} rows: top → bottom
 */
export const expandStage = (stage) => {
	const { layout } = stage;
	if (layout.length !== ROW_COUNT) {
		throw new Error(`${stage.name}: ${layout.length} rows (expected ${ROW_COUNT})`);
	}
	const width = layout[0].length;
	layout.forEach((row, index) => {
		if (row.length !== width) {
			throw new Error(`${stage.name}: row ${index} is ${row.length} cells wide (expected ${width})`);
		}
	});
	return { rows: layout, width };
};
