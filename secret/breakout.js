/*! secret/breakout.js — a glassy 3D breakout about atopic dermatitis care, hidden in profile.kcrt.net */
import * as THREE from "three/webgpu";
import { clamp, luminance, max, pass, renderOutput, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CAUSES, ICE_BRICK_ITEMS, ITEMS, ITEM_TYPES, PLAYABLE_ROWS, ROW_COUNT, STAGES, expandStage } from "./stages.js";
import { SoundEngine } from "./sound.js";
import { drawPicture } from "./drawings.js";
import { GamepadInput } from "./gamepad.js";

// The three stages are the three pillars of care: medicine, skin care and the home.
// The ball is a clear glass sphere holding the tool of the stage (ointment, soap, a vacuum cleaner)
// and the paddle is the hands that keep the care going. The ball falls under gravity and is kept
// alive with the paddle. Stages 1 and 2 are cleared by clearing every cause (fires, germs, sweat,
// and the hidden fires too); stage 3 is a boss fight against the mite king.
// Nothing here blames the player: a lost ball is just "try again", and scratching is never scolded.

// ---------- Tunables ----------
// World: x grows to the right (0 = start of the stage, 1 unit = 1 level cell), y = 0 is the paddle.
const BRICK_BOTTOM_Y = 1.5; // center of the lowest brick row
const CEILING_Y = BRICK_BOTTOM_Y + ROW_COUNT - 0.2;
const VIEW_BOTTOM_Y = -1.6;
const VIEW_TOP_Y = CEILING_Y + 0.6;
const VIEW_CENTER_Y = (VIEW_BOTTOM_Y + VIEW_TOP_Y) / 2;
const MIN_HALF_VIEW_WIDTH = 7;

const GRAVITY = 11; // low gravity: the ball floats, so there's time to get under it
const BALL_RADIUS = 0.4;
const BALL_LAUNCH_SPEED = 14; // a straight-up bounce almost reaches the ceiling
const BALL_MAX_SPEED = 19;
const MAX_BOUNCE_ANGLE = THREE.MathUtils.degToRad(55);
const PADDLE_VELOCITY_TRANSFER = 0.2;
const GHOST_AFTER_SECONDS = 8; // a ball stuck among the bricks passes through them after this
// 【壊している間の猶予】: a ball that is still breaking bricks (coins keep coming) isn't stuck,
// so every break leaves it at least this long before it would start passing through.
const GHOST_DELAY_AFTER_BREAK = 4;
const BALL_LOST_Y = VIEW_BOTTOM_Y - 1;
const MAX_BALLS = 6;

const PADDLE_WIDTH = 3.2;
const PADDLE_CATCH_MARGIN = 0.3; // a ball just past the paddle end still counts as a hit
const PADDLE_HEIGHT = 0.36;
const PADDLE_Y = 0;
const PADDLE_KEYBOARD_SPEED = 16;

const CONFETTI_HUES = [0.92, 0.02, 0.1, 0.17, 0.33, 0.5, 0.62, 0.75, 0.85];
const CAUSE_HUE_JITTER = 0.025; // neighbouring rows differ a little, so a cluster doesn't look flat
const BRICK_SIZE = 0.9;
const BRICK_DEPTH = 0.7;
const BRICK_COLLISION_REACH = BRICK_SIZE / 2 + BALL_RADIUS + 0.2;
const BUBBLE_BOB_AMPLITUDE = 1.1;
const BUBBLE_BOB_SPEED = 1.6;

const ITEM_RADIUS = 0.42;
const ITEM_FALL_SPEED = 3.2;
const RANDOM_DROP_CHANCE = 0.1;
// Bricks that appear during play (more germs, relit fires) drop items less often: they keep coming,
// so a lower chance keeps them from becoming an item farm, but they still help when the germs pile up.
const SPAWNED_DROP_CHANCE = 0.05;
const WIDE_DURATION = 12;
const WIDE_FACTOR = 1.6;
const GUARD_DURATION = 20;
const LAUNCH_GUARD_DURATION = 5; // every launch starts with a short guard
const GUARD_Y = PADDLE_Y - 0.9;
const BEAM_DURATION = 10;
const BEAM_COOLDOWN = 0.22;
const BEAM_SPEED = 14;
// The beam is a dollop of ointment (a puff of air in stage 3): a fat drop that puts out a fire
// completely, leaving no hidden fire.
const OINTMENT_RADIUS = 0.2;
const OINTMENT_LENGTH = 0.32;
const OINTMENT_HALF_WIDTH = OINTMENT_RADIUS;
const OINTMENT_TOP = OINTMENT_LENGTH / 2 + OINTMENT_RADIUS;
// Entering the Konami code while paused turns on MAX POWER (every power-up, for the rest of the run).
const KONAMI_CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
// B and A sit in swapped positions on Nintendo-style controllers, so either order is accepted.
const KONAMI_CODES = [KONAMI_CODE, [...KONAMI_CODE.slice(0, -2), "a", "b"]];
// Gamepad buttons used in the Konami code, named like the keys (face buttons by their Xbox labels).
const GAMEPAD_CHEAT_KEYS = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", faceRight: "b", faceBottom: "a" };
const MAX_POWER_EFFECT_TIME = 99;
const INITIAL_LIVES = 5;
const MAX_LIVES = 7;

// Coins burst out of broken bricks and fly into the paddle; every 100 coins give a life.
const COIN_POOL_SIZE = 260;
const COIN_RADIUS = 0.2;
const COIN_SCATTER_TIME = 0.35; // seconds of free flight before homing in on the paddle
const COIN_HOMING_SPEED = 10;
const COIN_SCORE = 5;
const COINS_PER_EXTRA_LIFE = 100;
const COIN_SOUND_INTERVAL_MS = 45;
/** @type {Record<string, number>} */
const COINS_PER_BRICK = { cause: 2, armored: 4, ice: 2 };
// Rare golden bricks: every hit spurts sparkles, and breaking one is a JACKPOT.
const GOLDEN_BRICK_CHANCE = 0.015;
const GOLDEN_HIT_POINTS = 3;
const GOLDEN_COINS_PER_HIT = 6;
const JACKPOT_COINS = 40;
const JACKPOT_SCORE = 2000;
const GOLDEN_EMOJI = "⭐";
const GOLDEN_SPARKLE_COLOR = new THREE.Color(0xfff2b0);

// Combo tiers: announced when reached, and the screen edge glows while the combo lasts.
const COMBO_TIERS = [
	{ combo: 4, label: "いいね！", color: "#7dff9b" },
	{ combo: 8, label: "すごい！", color: "#66ccff" },
	{ combo: 12, label: "つるスベ！", color: "#ffd966" },
	{ combo: 20, label: "つるスベ マスター!!", color: "#ff66dd" },
];
const MAX_SCORE_POPUPS = 40;

// Hit stop: the game freezes for a moment on heavy hits, to make them feel solid.
const HIT_STOP = { armored: 0.035, golden: 0.06, boss: 0.05, comboTier: 0.05, jackpot: 0.15 };
const SCORE_COUNT_UP_RATE = 10;

const DEADLINE_DASH_SPACING = 1;
// When only a few causes are left they pulse, so the last one is easy to find.
const FEW_LEFT_HIGHLIGHT = 3;
// 【最後の数個への寄せ】: with only a few left, a paddle bounce leans this much towards the nearest one.
const FEW_LEFT_AIM_ASSIST = 0.5;
// Keys 1–3 jump to a stage, but only while developing locally.
const IS_LOCAL_DEVELOPMENT = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
// Visits to these links are counted by link.kcrt.net (they just answer "OK").
const STATS_URLS = {
	enterGame: "https://link.kcrt.net/profile-kcrt-net-enter-game",
	clearGame: "https://link.kcrt.net/profile-kcrt-net-clear-game",
};

// Stage 3: the mite king (ダニ大王) sits at the top center and scatters little mites.
const BOSS_RADIUS = 1.5; // collision radius of its body
// After a hit it blinks and can't be hit for a moment, so a ball caught between it and the
// ceiling can't rattle off every hit point at once.
const BOSS_HIT_COOLDOWN = 1.1;
const BOSS_BASE_Y = 7.4; // its underside stays within easy reach of a bounce
const BOSS_SWAY_X = 3;
const BOSS_SWAY_SPEED = 0.55;
const BOSS_BOB_Y = 0.5;
const BOSS_GLOW = 0.15; // kept low: the bloom washes out a brighter body
const BOSS_DEATH_SECONDS = 0.9; // the stage clears after its defeat animation
// 【子分の間隔】: faster as the king gets weaker.
const MINION_INTERVAL = { full: 1.4, weak: 0.75 };
const MINION_POOL_SIZE = 40;
const MINION_SIZE = 0.75;
const MINION_GRAVITY = 3.2; // they drift down slowly, so there's time to vacuum them up
const MINION_SCORE = 20;
// 【吸い込み半径】: the vacuum sucks up little mites that come this close, without touching them.
const SUCTION_RADIUS = 1.9;
const SUCTION_PULL = 10; // how fast a caught mite closes in on the vacuum (per second, exponential)
// 【子分でちぢむ割合】: a mite reaching the bar makes it a little shorter; it slowly grows back.
const MINION_SHRINK = 0.88;
const MIN_PADDLE_SHRINK = 0.5;
const PADDLE_REGROW_PER_SECOND = 0.03;

// Stage 1: hidden fires (かくれ炎症). Passing over one again puts it out for good.
const EMBER_REACH = BALL_RADIUS + 0.75; // generous: going back over it should be easy to pull off
const EMBER_SCORE = 50; // more than a fresh fire: keeping on is the strongest play
const EMBER_COLOR = new THREE.Color(0xff7a33);
const EMBER_OUT_COLOR = new THREE.Color(0xdff6ff);

// Stage 2: multiplying germs. New ones never appear right next to a ball.
const SPAWN_CLEARANCE_FROM_BALL = 1.6;
const SPAWN_POP_DURATION = 0.35;

const BASE_BALL_COLOR = new THREE.Color(0x88ccff);
const LOST_BALL_COLOR = new THREE.Color(0xff5577);
const TRAIL_LENGTH = 8; // short: a long trail hides the picture in the ball and clutters the field
const SHARD_POOL_SIZE = 700;
const SHARDS_PER_BRICK = 16;
const DUST_COUNT = 140;
const DUST_HALF_RANGE_X = 20;
const BALL_PICTURE_WOBBLE = 0.35; // the picture inside the ball rocks instead of spinning, so it stays readable
const BALL_PICTURE_BRIGHTNESS = 0.62;
const BALL_RENDER_ORDER = 30; // after bricks, shards and coins
const BACKGROUND_CELLS_PER_UNIT = 0.35;

const CAMERA_FOV = 42;
const CAMERA_LEAD = 2.5; // the camera looks ahead in the direction the ball travels
const CAMERA_FOLLOW_RATE = 3;
const INTRO_DURATION = 1.1;
const BRICK_POP_DURATION = 0.18;
const TOAST_DURATION_MS = 1400;

// Where the loading bar (drawn by secret.js, which uses 0–45% to download and import the game)
// stands after each startup step. Compiling the shaders and drawing the first frame (which builds
// the bloom) are the slow parts, so they get most of the bar.
const STARTUP_PROGRESS = { overlay: 0.46, renderer: 0.48, prepared: 0.5, compiled: 0.75, submitted: 0.8, done: 1 };
// The first frame is one job on the GPU and can't report how far it got: while waiting for it,
// the bar creeps on with the elapsed time (never quite reaching the end), so it doesn't look stuck.
const FIRST_FRAME_CREEP = { until: 0.98, seconds: 1.5, intervalMs: 50 };

const STYLESHEET_URL = new URL("./breakout.css", import.meta.url).href;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

// ---------- Helpers ----------
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => {
	const c1 = 1.70158;
	const c3 = c1 + 1;
	return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const clamp01 = (value) => THREE.MathUtils.clamp(value, 0, 1);
const randomBetween = (min, max) => min + Math.random() * (max - min);
const randomElement = (array) => array[Math.floor(Math.random() * array.length)];
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

/**
 * Counts an event by visiting its link (not while developing locally). The response is
 * opaque and ignored; failures don't matter.
 * @param {keyof typeof STATS_URLS} event
 */
const reportStats = (event) => {
	if (IS_LOCAL_DEVELOPMENT) {
		return;
	}
	fetch(STATS_URLS[event], { mode: "no-cors", credentials: "omit", cache: "no-store", keepalive: true }).catch(() => {});
};

/** The highest combo tier reached by a combo count, or undefined. */
const comboTierFor = (combo) => COMBO_TIERS.findLast((tier) => combo >= tier.combo);

const loadStylesheet = (href) =>
	new Promise((resolve, reject) => {
		const link = document.createElement("link");
		link.rel = "stylesheet";
		link.href = href;
		link.addEventListener("load", () => resolve(link), { once: true });
		link.addEventListener("error", () => reject(new Error(`Failed to load ${href}`)), { once: true });
		document.head.append(link);
	});

const createCanvasTexture = (size, draw) => {
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	draw(canvas.getContext("2d"), size);
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;
};

/** Soft radial glow used around balls, items and background cells. */
const createGlowTexture = () =>
	createCanvasTexture(128, (context, size) => {
		const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
		gradient.addColorStop(0, "rgba(255,255,255,1)");
		gradient.addColorStop(0.35, "rgba(255,255,255,.35)");
		gradient.addColorStop(1, "rgba(255,255,255,0)");
		context.fillStyle = gradient;
		context.fillRect(0, 0, size, size);
	});

/** An emoji (a cause or an item) shown on the front of a brick or inside an item bubble. */
const createEmojiTexture = (emoji) =>
	createCanvasTexture(128, (context, size) => {
		context.font = `${Math.round(size * 0.78)}px ${EMOJI_FONT}`;
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.fillText(emoji, size / 2, size * 0.54);
	});

/** The vacuum's reach: a dashed circle with arrows pointing in. It turns slowly, like a whirl. */
/**
 * An outline around the ball: dark outside, bright inside, so it reads on bright and dark
 * backgrounds alike and stands out among the (bright, additive) effects.
 */
const createBallOutlineTexture = () =>
	createCanvasTexture(256, (context, size) => {
		const center = size / 2;
		context.lineWidth = size * 0.07;
		context.strokeStyle = "rgba(15, 10, 25, .85)";
		context.beginPath();
		context.arc(center, center, size * 0.44, 0, Math.PI * 2);
		context.stroke();
		context.lineWidth = size * 0.035;
		context.strokeStyle = "rgba(255, 255, 255, .95)";
		context.beginPath();
		context.arc(center, center, size * 0.385, 0, Math.PI * 2);
		context.stroke();
	});

const createSuctionTexture = () =>
	createCanvasTexture(256, (context, size) => {
		const center = size / 2;
		const radius = size * 0.46;
		context.strokeStyle = "rgba(220, 245, 255, .9)";
		context.lineWidth = size * 0.018;
		context.setLineDash([size * 0.06, size * 0.045]);
		context.beginPath();
		context.arc(center, center, radius, 0, Math.PI * 2);
		context.stroke();
		context.setLineDash([]);
		context.fillStyle = "rgba(220, 245, 255, .9)";
		for (let index = 0; index < 4; index++) {
			const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
			const outer = radius * 0.9;
			const inner = radius * 0.7;
			context.beginPath();
			context.moveTo(center + Math.cos(angle) * inner, center + Math.sin(angle) * inner);
			context.lineTo(center + Math.cos(angle + 0.12) * outer, center + Math.sin(angle + 0.12) * outer);
			context.lineTo(center + Math.cos(angle - 0.12) * outer, center + Math.sin(angle - 0.12) * outer);
			context.closePath();
			context.fill();
		}
	});

/** A picture without an emoji (the germ, little mites, what is inside the ball), drawn on a canvas. */
const createDrawingTexture = (drawing) => createCanvasTexture(128, (context, size) => drawPicture(context, size, drawing));

/** Disposes the geometries and materials of a level object tree (shared textures are kept). */
const disposeObjectTree = (root) => {
	root.traverse((object) => {
		if (!object.isSprite) {
			object.geometry?.dispose();
		}
		for (const material of [object.material].flat()) {
			material?.dispose();
		}
	});
};

// ---------- Game ----------
class BreakoutGame {
	/**
	 * @param {HTMLImageElement} photo
	 * @param {() => void} onStart - called when the game becomes visible
	 * @param {(fraction: number) => void} onProgress - startup progress: the position on the whole loading bar (see STARTUP_PROGRESS)
	 */
	constructor(photo, onStart, onProgress) {
		this.photo = photo;
		this.onStart = onStart;
		this.onProgress = onProgress;

		this.state = "loading"; // loading | intro | ready | playing | stageClear | over | complete | closed
		this.stageIndex = 0;
		this.score = 0;
		this.lives = INITIAL_LIVES;
		this.combo = 0;
		this.stateTime = 0;
		this.stageTime = 0;

		this.levelWidth = 0;
		this.levelGroup = null;

		this.paddleX = 0;
		this.paddleTargetX = 0;
		/** 1 = full length; little mites reaching the bar make it shorter (stage 3). */
		this.paddleShrink = 1;
		this.paddleVelocity = 0;
		this.paddleWidth = PADDLE_WIDTH;
		this.pointerClient = null;
		this.keysHeld = new Set();

		this.isPaused = false;
		this.messageBeforePause = "";
		this.recentPausedKeys = [];
		this.isMaxPower = false;

		this.coins = [];
		this.nextCoinIndex = 0;
		this.coinCount = 0;
		this.lastCoinSoundAt = 0;
		this.displayedScore = 0;
		this.hitStopTime = 0;
		this.scorePopupCount = 0;
		this.shownComboTier = undefined;
		this.tempVector = new THREE.Vector3();

		this.gamepad = new GamepadInput();
		this.gamepadMove = 0;
		this.isGamepadConnected = false;

		this.balls = [];
		this.ballIntroFrom = new THREE.Vector3();

		this.wideTime = 0;
		this.guardTime = 0;
		this.beamTime = 0;
		this.beamCooldown = 0;
		this.beams = [];
		this.items = [];

		this.boss = null;
		this.minions = [];
		this.itemDropTimer = 0;

		this.embers = [];
		this.multiplyTimer = 0;
		/** Lessons already explained by a toast in this run (each one is told once). */
		this.toldLessons = new Set();

		this.cameraX = 0;
		this.cameraShake = 0;
		this.cameraDistance = 30;
		this.halfViewWidth = MIN_HALF_VIEW_WIDTH;

		this.bricks = [];
		this.shards = [];
		this.dust = [];
		/** Brick / item faces by emoji or drawing name, shared between bricks. */
		this.faceTextures = new Map();

		this.raycaster = new THREE.Raycaster();
		this.pointer = new THREE.Vector2();
		this.fieldPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
		this.dummy = new THREE.Object3D();
		this.lastFrameTime = performance.now();

		// Created right away so it is still inside the user gesture that triggered the game.
		this.sound = new SoundEngine();

		this.closed = new Promise((resolve) => {
			this.resolveClosed = resolve;
		});
	}

	get stage() {
		return STAGES[this.stageIndex];
	}

	get leadBall() {
		return this.balls[0];
	}

	/** Item types that can appear in the current stage. */
	get stageItemTypes() {
		return this.stage.itemTypes ?? ITEM_TYPES;
	}

	/** How an item looks and is announced in the current stage. */
	itemLook(type) {
		return { ...ITEMS[type], ...this.stage.itemLooks?.[type] };
	}

	randomItem() {
		return randomElement(this.stageItemTypes);
	}

	/** Causes still to be cleared: cause bricks (also ones that appeared during play) and hidden fires. */
	get remainingCauses() {
		return this.bricks.filter((brick) => brick.alive && brick.cause !== undefined).length + this.embers.length;
	}

	async start() {
		const photoRect = this.photo.getBoundingClientRect();
		this.stylesheet = await loadStylesheet(STYLESHEET_URL);
		this.createOverlay();
		this.onProgress(STARTUP_PROGRESS.overlay);

		try {
			await this.createRenderer();
		} catch (error) {
			console.error(error);
			this.showOverlay();
			this.setMessage("この ブラウザでは あそべません 😢");
			setTimeout(() => this.close(), 2500);
			return this.closed;
		}
		this.onProgress(STARTUP_PROGRESS.renderer);
		await nextFrame();

		this.createScene();
		this.buildStage();
		this.onProgress(STARTUP_PROGRESS.prepared);
		await nextFrame();

		// Compile shaders and warm up the post-processing while the overlay is still invisible,
		// so the page keeps animating instead of freezing on the first frame.
		// The boss and a little mite are shown meanwhile so their shaders are ready when the last stage starts.
		const isBossVisible = this.bossGroup.visible;
		this.bossGroup.visible = true;
		this.minionPool[0].visible = true;
		await this.compileScene((fraction) => this.onProgress(THREE.MathUtils.lerp(STARTUP_PROGRESS.prepared, STARTUP_PROGRESS.compiled, fraction)));
		this.bossGroup.visible = isBossVisible;
		this.minionPool[0].visible = false;
		this.onProgress(STARTUP_PROGRESS.compiled);
		await nextFrame();
		await this.renderFirstFrame();
		this.onProgress(STARTUP_PROGRESS.done);
		await nextFrame();

		this.ballIntroFrom.copy(this.screenToField(photoRect.left + photoRect.width / 2, photoRect.top + photoRect.height / 2));
		this.photo.style.visibility = "hidden";
		this.showOverlay();
		reportStats("enterGame");
		this.bindEvents();
		this.startStage();
		this.lastFrameTime = performance.now();
		this.renderer.setAnimationLoop(() => this.tick());
		return this.closed;
	}

	/**
	 * Compiles the shaders of the scene, reporting the share of pipelines done (0–1).
	 * They are compiled for the scene pass's render target, as PassNode.compileAsync() does: the
	 * scene is drawn there (for the bloom), not onto the canvas, and pipelines made for the canvas
	 * would all be built again on the first frame. Unlike PassNode.compileAsync(), this reports progress.
	 * @param {(fraction: number) => void} onFraction
	 */
	async compileScene(onFraction) {
		const { renderer, scenePass } = this;
		const previousTarget = renderer.getRenderTarget();
		scenePass.renderTarget.samples = scenePass.options.samples ?? renderer.samples;
		const size = renderer.getDrawingBufferSize(new THREE.Vector2());
		scenePass.setSize(size.width, size.height);
		renderer.setRenderTarget(scenePass.renderTarget);
		try {
			await renderer.compileAsync(this.scene, this.camera, null, (event) => onFraction(event.total > 0 ? event.loaded / event.total : 1));
		} finally {
			renderer.setRenderTarget(previousTarget);
		}
	}

	/** Draws the first frame, which builds the bloom passes, and waits until the GPU has finished it. */
	async renderFirstFrame() {
		this.pipeline.render();
		this.onProgress(STARTUP_PROGRESS.submitted);
		const device = this.renderer.backend.device; // only the WebGPU backend has one
		if (!device) {
			return;
		}
		const startedAt = performance.now();
		const creep = setInterval(() => {
			const elapsed = (performance.now() - startedAt) / 1000;
			this.onProgress(THREE.MathUtils.lerp(STARTUP_PROGRESS.submitted, FIRST_FRAME_CREEP.until, 1 - Math.exp(-elapsed / FIRST_FRAME_CREEP.seconds)));
		}, FIRST_FRAME_CREEP.intervalMs);
		try {
			await device.queue.onSubmittedWorkDone();
		} finally {
			clearInterval(creep);
		}
	}

	showOverlay() {
		this.lockPage();
		this.onStart();
		this.overlay.classList.add("is-visible");
	}

	// ----- Setup -----
	createOverlay() {
		this.overlay = document.createElement("div");
		this.overlay.className = "secret-overlay";

		this.hud = document.createElement("div");
		this.hud.className = "secret-hud";
		this.scoreLabel = document.createElement("span");
		this.livesLabel = document.createElement("span");
		this.stageLabel = document.createElement("span");
		this.progressLabel = document.createElement("span");
		this.comboLabel = document.createElement("span");
		this.comboLabel.className = "secret-combo";
		this.effectsLabel = document.createElement("span");
		this.effectsLabel.className = "secret-effects";
		this.bossLabel = document.createElement("span");
		this.bossLabel.className = "secret-boss";
		this.coinLabel = document.createElement("span");
		this.coinLabel.className = "secret-coins";
		this.hud.append(this.scoreLabel, this.livesLabel, this.coinLabel, this.stageLabel, this.progressLabel, this.comboLabel, this.effectsLabel, this.bossLabel);

		this.comboEdge = document.createElement("div");
		this.comboEdge.className = "secret-edge";
		this.comboBurst = document.createElement("div");
		this.comboBurst.className = "secret-combo-burst";

		this.closeButton = document.createElement("button");
		this.closeButton.type = "button";
		this.closeButton.className = "secret-button secret-close";
		this.closeButton.setAttribute("aria-label", "Close");
		this.closeButton.textContent = "✕";

		this.muteButton = document.createElement("button");
		this.muteButton.type = "button";
		this.muteButton.className = "secret-button secret-mute";
		this.updateMuteButton();

		this.pauseButton = document.createElement("button");
		this.pauseButton.type = "button";
		this.pauseButton.className = "secret-button secret-pause";
		this.updatePauseButton();

		this.messageBox = document.createElement("div");
		this.messageBox.className = "secret-message";

		this.toast = document.createElement("div");
		this.toast.className = "secret-toast";

		this.overlay.append(this.comboEdge, this.comboBurst, this.hud, this.pauseButton, this.muteButton, this.closeButton, this.messageBox, this.toast);
		document.body.append(this.overlay);
		this.updateHud();
	}

	lockPage() {
		this.previousOverflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = "hidden";
	}

	async createRenderer() {
		this.renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true });
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		this.renderer.setSize(window.innerWidth, window.innerHeight);
		this.renderer.setClearColor(0x000000, 0);
		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
		await this.renderer.init();
		this.overlay.prepend(this.renderer.domElement);
	}

	createScene() {
		this.scene = new THREE.Scene();
		this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, window.innerWidth / window.innerHeight, 0.1, 200);

		this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
		this.environmentTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
		this.scene.environment = this.environmentTarget.texture;
		this.scene.environmentIntensity = 0.3;

		this.scene.add(new THREE.AmbientLight(0xffffff, 0.35));
		this.keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
		this.keyLight.position.set(4, 6, 10);
		this.scene.add(this.keyLight, this.keyLight.target);
		this.ballLight = new THREE.PointLight(BASE_BALL_COLOR, 25, 14, 2);
		this.ballLight.position.z = 2.5;
		this.scene.add(this.ballLight);

		this.glowTexture = createGlowTexture();
		// Drawn over everything (no depth test, late render order): the ball is never hidden by effects.
		this.ballOutlineMaterial = new THREE.SpriteMaterial({ map: createBallOutlineTexture(), transparent: true, depthTest: false, depthWrite: false });
		this.suctionMaterial = new THREE.SpriteMaterial({ map: createSuctionTexture(), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
		this.ballShellGeometry = new THREE.SphereGeometry(BALL_RADIUS, 48, 32);
		this.trailGeometry = new THREE.SphereGeometry(BALL_RADIUS, 16, 12);
		this.itemShellGeometry = new THREE.SphereGeometry(ITEM_RADIUS, 32, 24);

		this.brickGeometry = new THREE.BoxGeometry(BRICK_SIZE, BRICK_SIZE, BRICK_DEPTH);
		this.brickEdgesGeometry = new THREE.EdgesGeometry(this.brickGeometry);
		this.brickIconGeometry = new THREE.PlaneGeometry(BRICK_SIZE * 0.82, BRICK_SIZE * 0.82);
		this.bubbleGeometry = new THREE.SphereGeometry(BRICK_SIZE * 0.5, 32, 24);

		this.createPaddle();
		this.createGuard();
		this.createBeams();
		this.createBoss();
		this.createMinions();
		this.createShards();
		this.createCoins();
		this.createDust();
		this.createPipeline();
	}

	/** (Re)creates everything that belongs to the current stage: bricks, deadline, backdrop and boss. */
	buildStage() {
		for (const brick of this.bricks) {
			this.scene.remove(brick.mesh);
			brick.mesh.material.dispose();
			brick.edges?.material.dispose();
			brick.icon?.material.dispose();
		}
		this.bricks = [];
		if (this.levelGroup) {
			this.scene.remove(this.levelGroup);
			disposeObjectTree(this.levelGroup);
		}
		this.levelGroup = new THREE.Group();
		this.scene.add(this.levelGroup);

		const { rows, width } = expandStage(this.stage);
		this.levelWidth = width;
		this.overlay.style.background = this.stage.theme.background;
		// The ball shows the tool of the stage.
		this.ballTexture = this.getFaceTexture(`drawing:${this.stage.ball}`, () => createDrawingTexture(this.stage.ball));
		for (const ball of this.balls) {
			ball.photoSprite.material.map = this.ballTexture;
			ball.suction.visible = this.stage.boss !== undefined;
		}
		const beamColor = this.itemLook("beam").color;
		this.beamMaterial.color.setHex(beamColor);
		this.beamMaterial.emissive.setHex(beamColor);

		rows.forEach((rowLayout, row) => {
			[...rowLayout].forEach((cell, column) => {
				if (cell === ".") {
					return;
				}
				const item = cell === "?" ? this.randomItem() : ICE_BRICK_ITEMS[cell];
				const basicKind = item ? "ice" : { a: "armored", s: "scenery", r: "bubble" }[cell] ?? "cause";
				const isGolden = (basicKind === "cause" || basicKind === "armored") && Math.random() < GOLDEN_BRICK_CHANCE;
				const kind = isGolden ? "golden" : basicKind;
				const cause = { cause: randomElement(this.stage.causes), armored: this.stage.armored?.cause }[kind];
				this.bricks.push(this.createBrick({ kind, item, cause, row, column }));
			});
		});

		this.clearEmbers();
		this.multiplyTimer = 0;

		this.createBackdrop();
		this.createDeadline();
		this.resetBoss();
		this.fitCamera(); // the view depends on the stage width
	}

	createBackdrop() {
		const { theme } = this.stage;
		const margin = 30;
		const startX = 0;
		const spanWidth = this.levelWidth;
		const spanCenterX = this.levelWidth / 2;
		const height = VIEW_TOP_Y - VIEW_BOTTOM_Y + 8;
		const backPanel = new THREE.Mesh(
			new THREE.PlaneGeometry(spanWidth + margin * 2, height),
			new THREE.MeshBasicMaterial({ color: theme.panel, transparent: true, opacity: 0.35, depthWrite: false }),
		);
		backPanel.position.set(spanCenterX, VIEW_CENTER_Y, -0.9);

		// A grid of 2-unit squares behind the field; it makes the camera movement easy to feel.
		const gridPoints = [];
		const bottom = VIEW_BOTTOM_Y - 2;
		const top = VIEW_TOP_Y + 2;
		for (let x = startX - margin; x <= this.levelWidth + margin; x += 2) {
			gridPoints.push(x, bottom, 0, x, top, 0);
		}
		for (let y = Math.ceil(bottom / 2) * 2; y <= top; y += 2) {
			gridPoints.push(startX - margin, y, 0, this.levelWidth + margin, y, 0);
		}
		const gridGeometry = new THREE.BufferGeometry();
		gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(gridPoints, 3));
		const grid = new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({ color: theme.cell, transparent: true, opacity: 0.14, depthWrite: false }));
		grid.position.z = -0.88;

		// Big blurry cells floating far behind the field.
		const cellMaterial = new THREE.SpriteMaterial({
			map: this.glowTexture,
			color: new THREE.Color(theme.cell),
			transparent: true,
			opacity: 0.16,
			blending: THREE.AdditiveBlending,
			depthWrite: false,
		});
		const cellCount = Math.round(spanWidth * BACKGROUND_CELLS_PER_UNIT);
		for (let index = 0; index < cellCount; index++) {
			const cell = new THREE.Sprite(cellMaterial);
			cell.position.set(randomBetween(startX - margin / 2, this.levelWidth + margin / 2), randomBetween(VIEW_BOTTOM_Y - 4, VIEW_TOP_Y + 4), randomBetween(-12, -4));
			cell.scale.setScalar(randomBetween(2, 7));
			this.levelGroup.add(cell);
		}

		// Glowing walls at both ends of the stage and along the ceiling.
		this.wallMaterial = new THREE.MeshStandardMaterial({ color: 0x111122, emissive: theme.cell, emissiveIntensity: 1.6, transparent: true, opacity: 0.9 });
		const sideGeometry = new THREE.BoxGeometry(0.12, CEILING_Y - PADDLE_Y + 1.2, 0.12);
		const wallCenterY = (CEILING_Y + PADDLE_Y - 1.2) / 2;
		const leftWall = new THREE.Mesh(sideGeometry, this.wallMaterial);
		leftWall.position.set(-0.06, wallCenterY, 0);
		const rightWall = new THREE.Mesh(sideGeometry.clone(), this.wallMaterial);
		rightWall.position.set(this.levelWidth + 0.06, wallCenterY, 0);
		const ceiling = new THREE.Mesh(new THREE.BoxGeometry(spanWidth + 0.24, 0.12, 0.12), this.wallMaterial);
		ceiling.position.set(spanCenterX, CEILING_Y + 0.06, 0);
		this.levelGroup.add(backPanel, grid, leftWall, rightWall, ceiling);
	}

	/**
	 * A dim red dashed line under the paddle: below it the ball is lost. It is kept dark and
	 * dashed so it can't be mistaken for the (bright, solid) guard.
	 */
	createDeadline() {
		const startX = 0;
		const dashCount = Math.ceil(this.levelWidth / DEADLINE_DASH_SPACING);
		const deadline = new THREE.InstancedMesh(
			new THREE.BoxGeometry(DEADLINE_DASH_SPACING * 0.5, 0.05, 0.05),
			new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4466).multiplyScalar(0.55), transparent: true, opacity: 0.6, depthWrite: false }),
			dashCount,
		);
		// The shared dummy may still hold the rotation / scale of the last shard.
		this.dummy.rotation.set(0, 0, 0);
		this.dummy.scale.setScalar(1);
		for (let index = 0; index < dashCount; index++) {
			this.dummy.position.set(startX + (index + 0.5) * DEADLINE_DASH_SPACING, PADDLE_Y - PADDLE_HEIGHT / 2 - 0.25, 0);
			this.dummy.updateMatrix();
			deadline.setMatrixAt(index, this.dummy.matrix);
		}
		this.levelGroup.add(deadline);
	}

	createPaddle() {
		const geometry = new THREE.CapsuleGeometry(PADDLE_HEIGHT / 2, PADDLE_WIDTH - PADDLE_HEIGHT, 8, 24);
		geometry.rotateZ(Math.PI / 2);
		this.paddleMaterial = new THREE.MeshPhysicalMaterial({
			color: 0xbfe8ff,
			emissive: 0x44bbff,
			emissiveIntensity: 0.8,
			transparent: true,
			opacity: 0.75,
			roughness: 0.05,
			metalness: 0.1,
			clearcoat: 1,
			iridescence: 1,
			iridescenceIOR: 1.5,
		});
		this.paddle = new THREE.Mesh(geometry, this.paddleMaterial);
		this.paddle.position.set(this.paddleX, PADDLE_Y, 0);
		this.scene.add(this.paddle);

		// Beam emitters at both ends of the paddle, shown while the beam item is active.
		const emitterMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(ITEMS.beam.color).multiplyScalar(2) });
		const emitterGeometry = new THREE.ConeGeometry(0.14, 0.4, 12);
		this.beamEmitters = [-1, 1].map((side) => {
			const emitter = new THREE.Mesh(emitterGeometry, emitterMaterial);
			emitter.userData.side = side;
			emitter.visible = false;
			this.scene.add(emitter);
			return emitter;
		});
	}

	createGuard() {
		this.guardMaterial = new THREE.MeshStandardMaterial({
			color: 0x112233,
			emissive: ITEMS.guard.color,
			emissiveIntensity: 2,
			transparent: true,
			opacity: 0.85,
		});
		// Unit width: scaled to the visible width every frame, as it follows the camera.
		this.guard = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.3), this.guardMaterial);
		this.guard.position.set(0, GUARD_Y, 0);
		this.guard.visible = false;
		this.scene.add(this.guard);
	}

	createBeams() {
		// A white, glossy dollop of ointment.
		this.ointmentGeometry = new THREE.CapsuleGeometry(OINTMENT_RADIUS, OINTMENT_LENGTH, 6, 12);
		this.beamMaterial = new THREE.MeshPhysicalMaterial({
			color: ITEMS.beam.color,
			emissive: ITEMS.beam.color,
			emissiveIntensity: 0.6,
			roughness: 0.15,
			clearcoat: 1,
		});
	}

	/**
	 * The mite king: a house dust mite seen from above, as under a microscope, facing the camera.
	 * A pale, see-through oval body with the darker gut showing through, mouthparts in front,
	 * four pairs of jointed legs (the front two reach forward, the back two backward) and long
	 * hairs at the rear. House dust mites have no eyes, so it has none; a small crown makes it the king.
	 */
	createBoss() {
		this.bossGroup = new THREE.Group();
		this.bossShellMaterial = new THREE.MeshPhysicalMaterial({
			color: 0xbf9b68, // darker than it looks: the lights and the bloom brighten it a lot
			emissive: 0x3a2410,
			emissiveIntensity: BOSS_GLOW,
			transparent: true,
			opacity: 0.8,
			roughness: 0.6,
			clearcoat: 0.3,
			depthWrite: false,
		});
		const body = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.bossShellMaterial);
		body.scale.set(1.35, 1.7, 0.75);
		body.renderOrder = 2;
		// A shallow groove across the back, where the front and rear parts of the body meet.
		const groove = new THREE.Mesh(
			new THREE.TorusGeometry(1, 0.035, 8, 48, Math.PI * 0.8).rotateZ(Math.PI * 1.1),
			new THREE.MeshStandardMaterial({ color: 0xa8875a }),
		);
		groove.scale.set(1.3, 0.35, 1);
		groove.position.set(0, 0.55, 0.62);
		const gut = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0x7a4a22, emissive: 0x3a1e08, emissiveIntensity: 0.3 }));
		gut.scale.set(0.55, 0.75, 0.35);
		gut.position.set(0.1, -0.2, 0);
		gut.renderOrder = 1;

		const limbMaterial = new THREE.MeshStandardMaterial({ color: 0xb07a45, emissive: 0x3a1e08, emissiveIntensity: 0.3, roughness: 0.5 });
		const mouthBase = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), limbMaterial);
		mouthBase.scale.set(0.42, 0.5, 0.3);
		mouthBase.position.set(0, 1.75, 0);
		const pincerGeometry = new THREE.CapsuleGeometry(0.1, 0.35, 4, 8);
		const pincers = [-1, 1].map((side) => {
			const pincer = new THREE.Mesh(pincerGeometry, limbMaterial);
			pincer.position.set(side * 0.15, 2.2, 0);
			pincer.rotation.z = -side * 0.25;
			return pincer;
		});

		// Legs: two segments each, pivoting at the body (thigh) and at the knee.
		const thighLength = 1.0;
		const shinLength = 0.95;
		const thighGeometry = new THREE.CapsuleGeometry(0.12, thighLength, 4, 8).translate(0, thighLength / 2, 0);
		const shinGeometry = new THREE.CapsuleGeometry(0.09, shinLength, 4, 8).translate(0, shinLength / 2, 0);
		const jointGeometry = new THREE.SphereGeometry(0.15, 12, 8);
		const legPairs = [
			{ y: 1.0, angle: 0.55, knee: 0.55 }, // reach forward
			{ y: 0.5, angle: 1.15, knee: 0.45 },
			{ y: -0.5, angle: 2.0, knee: -0.45 }, // reach backward
			{ y: -0.95, angle: 2.55, knee: -0.5 },
		];
		this.bossLegs = legPairs.flatMap(({ y, angle, knee }, pairIndex) =>
			[-1, 1].map((side) => {
				const hip = new THREE.Group();
				hip.position.set(side * 1.05 * Math.sqrt(Math.max(1 - (y / 1.7) ** 2, 0.2)), y, 0);
				const thigh = new THREE.Mesh(thighGeometry, limbMaterial);
				const kneeJoint = new THREE.Group();
				kneeJoint.position.y = thighLength;
				kneeJoint.rotation.z = side * knee;
				kneeJoint.add(new THREE.Mesh(jointGeometry, limbMaterial), new THREE.Mesh(shinGeometry, limbMaterial));
				hip.add(thigh, kneeJoint);
				// rotation.z turns counter-clockwise from +y; mirrored for the left side.
				hip.userData = { baseAngle: -side * angle, side, phase: pairIndex * 1.3 + (side > 0 ? Math.PI : 0) };
				hip.rotation.z = hip.userData.baseAngle;
				return hip;
			}),
		);

		// Long hairs (setae) at the rear and sides.
		const hairMaterial = new THREE.MeshBasicMaterial({ color: 0xd9b98a });
		const hairs = [-0.5, -0.2, 0.2, 0.5, -1.1, 1.1].map((spread) => {
			const length = Math.abs(spread) > 1 ? 1.0 : 1.4;
			const hair = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.012, length, 5).translate(0, -length / 2, 0), hairMaterial);
			hair.position.set(spread * 0.6, Math.abs(spread) > 1 ? -0.9 : -1.55, 0);
			hair.rotation.z = spread * 0.45;
			return hair;
		});

		// A little crown: it is the king, after all.
		const crown = new THREE.Mesh(
			new THREE.CylinderGeometry(0.4, 0.48, 0.38, 5, 1, true),
			new THREE.MeshStandardMaterial({ color: 0xffcc33, emissive: 0xffaa00, emissiveIntensity: 0.8, metalness: 1, roughness: 0.3, side: THREE.DoubleSide }),
		);
		crown.position.set(0, 1.25, 0.55);
		crown.rotation.x = 0.5;

		this.bossGroup.add(gut, body, groove, mouthBase, ...pincers, ...this.bossLegs, ...hairs, crown);
		this.bossGroup.visible = false;
		this.scene.add(this.bossGroup);
	}

	/** A pool of little mites (sprites sharing one material), scattered by the mite king. */
	createMinions() {
		this.minionMaterial = new THREE.SpriteMaterial({ map: this.getFaceTexture("drawing:mite", () => createDrawingTexture("mite")), transparent: true, depthWrite: false });
		this.minionPool = Array.from({ length: MINION_POOL_SIZE }, () => {
			const sprite = new THREE.Sprite(this.minionMaterial);
			sprite.scale.setScalar(MINION_SIZE);
			sprite.visible = false;
			this.scene.add(sprite);
			return sprite;
		});
	}

	resetBoss() {
		this.clearMinions();
		this.paddleShrink = 1;
		const rule = this.stage.boss;
		if (!rule) {
			this.boss = null;
			this.bossGroup.visible = false;
			return;
		}
		this.boss = {
			position: new THREE.Vector3(this.levelWidth / 2, BOSS_BASE_Y, 0),
			hitPoints: rule.hitPoints,
			maxHitPoints: rule.hitPoints,
			hitCooldown: 0,
			spawnTimer: MINION_INTERVAL.full,
			flash: 0,
			deathTime: 0,
		};
		this.itemDropTimer = randomBetween(...rule.itemIntervalSeconds);
		this.bossShellMaterial.opacity = 0.8;
		this.bossGroup.visible = true;
		this.bossGroup.scale.setScalar(1);
		this.bossGroup.position.copy(this.boss.position);
	}

	/**
	 * @param {{ kind: string, item?: string, cause?: string, row: number, column: number, isSpawned?: boolean }} options
	 *   isSpawned: appeared during play (a relit fire or a new germ); gives no coins, so it can't be farmed
	 */
	createBrick({ kind, item, cause, row, column, isSpawned = false }) {
		const x = column + 0.5;
		const y = BRICK_BOTTOM_Y + (ROW_COUNT - 1 - row);
		let color;
		let material;
		let geometry = this.brickGeometry;
		switch (kind) {
			case "golden":
				color = new THREE.Color(0xffc933);
				material = new THREE.MeshPhysicalMaterial({ color, emissive: 0xffaa00, emissiveIntensity: 0.6, metalness: 1, roughness: 0.2, clearcoat: 1 });
				break;
			case "scenery":
				color = new THREE.Color(this.stage.theme.scenery);
				material = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.15, roughness: 0.55, clearcoat: 0.6, transparent: true, opacity: 0.92 });
				break;
			case "bubble":
				// A soap bubble: clear, rainbow-tinted glass.
				color = new THREE.Color(0xdff6ff);
				geometry = this.bubbleGeometry;
				material = new THREE.MeshPhysicalMaterial({
					color,
					emissive: 0x8fd8ff,
					emissiveIntensity: 0.12,
					transparent: true,
					opacity: 0.35,
					roughness: 0,
					clearcoat: 1,
					iridescence: 1,
					iridescenceIOR: 1.3,
					depthWrite: false,
				});
				break;
			case "ice":
				color = new THREE.Color(0x3d8fd6);
				material = new THREE.MeshPhysicalMaterial({
					color,
					emissive: 0x2a6fb0,
					emissiveIntensity: 0.2,
					transparent: true,
					opacity: 0.45,
					roughness: 0.35,
					iridescence: 0.4,
					iridescenceIOR: 1.3,
					depthWrite: false,
				});
				break;
			default: {
				const isArmored = kind === "armored";
				const { hue, saturation } = CAUSES[cause];
				const jitter = ((row % 3) - 1) * CAUSE_HUE_JITTER;
				color = new THREE.Color().setHSL((hue + jitter + 1) % 1, saturation, isArmored ? 0.62 : 0.5);
				material = new THREE.MeshPhysicalMaterial({
					color,
					emissive: color,
					emissiveIntensity: isArmored ? 0.3 : 0.12,
					transparent: true,
					opacity: isArmored ? 0.45 : 0.25,
					roughness: 0.15,
					iridescence: 0.5,
					iridescenceIOR: 1.4,
					depthWrite: false,
				});
			}
		}

		const mesh = new THREE.Mesh(geometry, material);
		mesh.position.set(x, y, 0);
		mesh.renderOrder = 2;

		let edges = null;
		if (kind !== "bubble") {
			edges = new THREE.LineSegments(
				this.brickEdgesGeometry,
				new THREE.LineBasicMaterial({ color: color.clone().multiplyScalar(kind === "scenery" ? 1.2 : 2.5), transparent: true, opacity: kind === "scenery" ? 0.5 : 0.9 }),
			);
			mesh.add(edges);
		}

		// Ice bricks show the item they hold, causes show what they are.
		let icon = null;
		const iconMap = item ? this.getEmojiTexture(this.itemLook(item).emoji) : kind === "golden" ? this.getEmojiTexture(GOLDEN_EMOJI) : cause ? this.getCauseTexture(cause) : null;
		if (iconMap) {
			icon = new THREE.Mesh(
				this.brickIconGeometry,
				new THREE.MeshBasicMaterial({
					map: iconMap,
					color: new THREE.Color(0xffffff).multiplyScalar(0.85),
					transparent: true,
					depthWrite: false,
				}),
			);
			// On the front face, drawn after the (non depth-writing) glass so the surface doesn't wash it out.
			icon.position.z = BRICK_DEPTH / 2 + 0.02;
			icon.renderOrder = 3;
			mesh.add(icon);
		}
		this.scene.add(mesh);

		const maxHitPoints = { armored: 2, golden: GOLDEN_HIT_POINTS }[kind] ?? 1;
		return {
			mesh,
			edges,
			icon,
			kind,
			item,
			cause,
			row,
			column,
			isSpawned,
			spawnAge: isSpawned ? 0 : SPAWN_POP_DURATION,
			color,
			x,
			baseY: y,
			y,
			bobPhase: column * 0.9 + row,
			halfSize: BRICK_SIZE / 2,
			isBreakable: kind !== "scenery" && kind !== "bubble",
			maxHitPoints,
			hitPoints: maxHitPoints,
			baseOpacity: material.opacity,
			introDelay: Math.min(x, 24) * 0.012 + row * 0.02,
			alive: true,
			popTime: 0,
		};
	}

	getEmojiTexture(emoji) {
		return this.getFaceTexture(`emoji:${emoji}`, () => createEmojiTexture(emoji));
	}

	/** @param {string} cause - a key of CAUSES */
	getCauseTexture(cause) {
		const { emoji, drawing } = CAUSES[cause];
		return emoji ? this.getEmojiTexture(emoji) : this.getFaceTexture(`drawing:${drawing}`, () => createDrawingTexture(drawing));
	}

	getFaceTexture(key, create) {
		let texture = this.faceTextures.get(key);
		if (!texture) {
			texture = create();
			this.faceTextures.set(key, texture);
		}
		return texture;
	}

	createShards() {
		this.shardMesh = new THREE.InstancedMesh(
			new THREE.TetrahedronGeometry(0.16),
			// A little below full strength, so a burst of shards doesn't swallow the ball.
			new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }),
			SHARD_POOL_SIZE,
		);
		this.shardMesh.frustumCulled = false;
		const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
		const white = new THREE.Color(0xffffff);
		for (let index = 0; index < SHARD_POOL_SIZE; index++) {
			this.shardMesh.setMatrixAt(index, hidden);
			this.shardMesh.setColorAt(index, white);
			this.shards.push({
				life: 0,
				maxLife: 1,
				position: new THREE.Vector3(),
				velocity: new THREE.Vector3(),
				rotation: new THREE.Euler(),
				spin: new THREE.Vector3(),
				size: 1,
			});
		}
		this.nextShardIndex = 0;
		this.scene.add(this.shardMesh);
	}

	createDust() {
		this.dustMesh = new THREE.InstancedMesh(
			new THREE.OctahedronGeometry(0.05),
			new THREE.MeshBasicMaterial({ color: 0xffd0d8, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }),
			DUST_COUNT,
		);
		this.dustMesh.frustumCulled = false;
		for (let index = 0; index < DUST_COUNT; index++) {
			this.dust.push({
				position: new THREE.Vector3(randomBetween(-DUST_HALF_RANGE_X, DUST_HALF_RANGE_X), randomBetween(VIEW_BOTTOM_Y - 6, VIEW_TOP_Y + 6), randomBetween(-10, -1.5)),
				speed: randomBetween(0.3, 1.2),
				phase: Math.random() * Math.PI * 2,
			});
		}
		this.scene.add(this.dustMesh);
	}

	createPipeline() {
		this.pipeline = new THREE.RenderPipeline(this.renderer);
		this.scenePass = pass(this.scene, this.camera);
		const sceneColor = this.scenePass.getTextureNode("output");
		const bloomColor = bloom(sceneColor, 0.9, 0.35, 0.3);
		// The canvas stays transparent so the page shows through. The scene pass holds
		// premultiplied colors, so un-premultiply before tone mapping / sRGB conversion
		// and premultiply again afterwards; otherwise translucent areas wash out.
		const premultipliedColor = sceneColor.rgb.add(bloomColor.rgb);
		const alpha = clamp(sceneColor.a.add(luminance(bloomColor.rgb)), 0, 1);
		const straightColor = premultipliedColor.div(max(alpha, 1e-4));
		const displayColor = renderOutput(vec4(straightColor, 1), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace);
		this.pipeline.outputColorTransform = false;
		this.pipeline.outputNode = vec4(displayColor.rgb.mul(alpha), alpha);
	}

	// ----- Balls -----
	createBall(position, velocity = new THREE.Vector3()) {
		const color = BASE_BALL_COLOR.clone();
		const group = new THREE.Group();

		// The tool of the stage (ointment, soap, a vacuum cleaner) inside the clear glass.
		// Dimmed a little and the glow kept soft, so the bloom doesn't wash the picture out.
		const photoSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.ballTexture, color: new THREE.Color(BALL_PICTURE_BRIGHTNESS, BALL_PICTURE_BRIGHTNESS, BALL_PICTURE_BRIGHTNESS), transparent: true }));
		photoSprite.scale.setScalar(BALL_RADIUS * 2.2);
		photoSprite.material.depthTest = false;
		photoSprite.renderOrder = BALL_RENDER_ORDER + 1;
		const outline = new THREE.Sprite(this.ballOutlineMaterial);
		outline.scale.setScalar(BALL_RADIUS * 2.3);
		outline.renderOrder = BALL_RENDER_ORDER;

		const shell = new THREE.Mesh(
			this.ballShellGeometry,
			new THREE.MeshPhysicalMaterial({
				color: 0xffffff,
				transparent: true,
				opacity: 0.07,
				roughness: 0,
				clearcoat: 1,
				iridescence: 1,
				iridescenceIOR: 1.3,
				depthWrite: false,
			}),
		);
		shell.renderOrder = 2;

		const glow = new THREE.Sprite(
			new THREE.SpriteMaterial({
				map: this.glowTexture,
				color,
				transparent: true,
				opacity: 0.2,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
			}),
		);
		glow.scale.setScalar(BALL_RADIUS * 3.6);
		glow.renderOrder = 0;

		// Stage 3: shows how far the vacuum reaches.
		const suction = new THREE.Sprite(this.suctionMaterial);
		suction.scale.setScalar(SUCTION_RADIUS * 2);
		suction.visible = this.stage.boss !== undefined;

		group.add(glow, photoSprite, shell, suction, outline);
		this.scene.add(group);

		const trail = Array.from({ length: TRAIL_LENGTH }, (_, index) => {
			const mesh = new THREE.Mesh(
				this.trailGeometry,
				new THREE.MeshBasicMaterial({
					color,
					transparent: true,
					opacity: 0.22 * (1 - index / TRAIL_LENGTH),
					blending: THREE.AdditiveBlending,
					depthWrite: false,
				}),
			);
			mesh.visible = false;
			this.scene.add(mesh);
			return mesh;
		});

		const ball = { position: position.clone(), velocity: velocity.clone(), spin: 0, airTime: 0, color, group, photoSprite, shell, glow, suction, trail, history: [] };
		this.balls.push(ball);
		return ball;
	}

	removeBall(ball) {
		this.scene.remove(ball.group);
		for (const mesh of ball.trail) {
			this.scene.remove(mesh);
			mesh.material.dispose();
		}
		ball.photoSprite.material.dispose();
		ball.shell.material.dispose();
		ball.glow.material.dispose();
		this.balls.splice(this.balls.indexOf(ball), 1);
	}

	resetBalls() {
		while (this.balls.length > 0) {
			this.removeBall(this.balls[0]);
		}
		this.createBall(this.restingBallPosition());
	}

	restingBallPosition() {
		return new THREE.Vector3(this.paddleX, PADDLE_Y + PADDLE_HEIGHT / 2 + BALL_RADIUS + 0.02, 0);
	}

	isGhost(ball) {
		return ball.airTime > GHOST_AFTER_SECONDS;
	}

	// ----- Input -----
	bindEvents() {
		this.handlePointerMove = (event) => {
			// Converted to a field position every frame, since the camera keeps moving.
			this.pointerClient = { x: event.clientX, y: event.clientY };
		};
		this.handlePointerDown = (event) => {
			this.sound.resume();
			this.handlePointerMove(event);
			this.handleAction();
		};
		this.handleKeyDown = (event) => {
			this.sound.resume();
			if (event.key === "Escape") {
				this.close();
			} else if (event.key === "p" || event.key === "P") {
				this.togglePause();
			} else if (IS_LOCAL_DEVELOPMENT && /^[1-9]$/.test(event.key) && Number(event.key) <= STAGES.length) {
				this.jumpToStage(Number(event.key) - 1);
			} else if (this.isPaused && this.handlePausedInput(event.key.length === 1 ? event.key.toLowerCase() : event.key)) {
				event.preventDefault();
			} else if (event.key === " " || event.key === "Enter") {
				event.preventDefault();
				this.handleAction();
			} else if (event.key === "m" || event.key === "M") {
				this.toggleMute();
			} else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
				event.preventDefault();
				this.pointerClient = null;
				this.keysHeld.add(event.key);
			}
		};
		this.handleKeyUp = (event) => this.keysHeld.delete(event.key);
		this.handleResize = () => {
			this.renderer.setSize(window.innerWidth, window.innerHeight);
			this.fitCamera();
		};
		this.handleClose = () => this.close();
		this.handleMute = () => this.toggleMute();
		this.handlePauseButton = () => this.togglePause();
		this.handleVisibilityChange = () => {
			if (document.hidden) {
				this.pause();
			}
		};

		const canvas = this.renderer.domElement;
		canvas.addEventListener("pointermove", this.handlePointerMove);
		canvas.addEventListener("pointerdown", this.handlePointerDown);
		window.addEventListener("keydown", this.handleKeyDown);
		window.addEventListener("keyup", this.handleKeyUp);
		window.addEventListener("resize", this.handleResize);
		this.closeButton.addEventListener("click", this.handleClose);
		this.muteButton.addEventListener("click", this.handleMute);
		this.pauseButton.addEventListener("click", this.handlePauseButton);
		document.addEventListener("visibilitychange", this.handleVisibilityChange);
	}

	unbindEvents() {
		if (this.renderer) {
			this.renderer.domElement.removeEventListener("pointermove", this.handlePointerMove);
			this.renderer.domElement.removeEventListener("pointerdown", this.handlePointerDown);
		}
		window.removeEventListener("keydown", this.handleKeyDown);
		window.removeEventListener("keyup", this.handleKeyUp);
		window.removeEventListener("resize", this.handleResize);
		this.closeButton.removeEventListener("click", this.handleClose);
		this.muteButton.removeEventListener("click", this.handleMute);
		this.pauseButton.removeEventListener("click", this.handlePauseButton);
		document.removeEventListener("visibilitychange", this.handleVisibilityChange);
	}

	handleAction() {
		if (this.isPaused) {
			this.resume();
			return;
		}
		switch (this.state) {
			case "ready":
				this.launchBall();
				break;
			case "playing":
				this.fireBeam();
				break;
			case "stageClear":
				this.stageIndex += 1;
				this.buildStage();
				this.startStage();
				break;
			case "over":
				// A break, not a reset: every player gets to see all three pillars.
				this.lives = INITIAL_LIVES;
				this.buildStage();
				this.startStage();
				break;
			case "complete":
				this.stageIndex = 0;
				this.score = 0;
				this.lives = INITIAL_LIVES;
				this.isMaxPower = false;
				this.coinCount = 0;
				this.buildStage();
				this.startStage();
				break;
		}
	}

	toggleMute() {
		this.sound.toggleMuted();
		this.updateMuteButton();
	}

	updateMuteButton() {
		const muted = this.sound.muted;
		this.muteButton.textContent = muted ? "🔇" : "🔊";
		this.muteButton.setAttribute("aria-label", muted ? "Unmute" : "Mute");
	}

	/** Development shortcut (localhost only): restarts the run at the given stage. */
	jumpToStage(index) {
		if (this.state === "loading" || this.state === "closed") {
			return;
		}
		this.isPaused = false;
		this.updatePauseButton();
		this.stageIndex = index;
		this.buildStage();
		this.startStage();
	}

	// ----- Pause -----
	get canPause() {
		return this.state === "intro" || this.state === "ready" || this.state === "playing";
	}

	togglePause() {
		if (this.isPaused) {
			this.resume();
		} else {
			this.pause();
		}
	}

	pause() {
		if (this.isPaused || !this.canPause) {
			return;
		}
		this.isPaused = true;
		this.messageBeforePause = this.messageBox.textContent;
		this.recentPausedKeys = [];
		this.keysHeld.clear();
		this.showPausedMessage();
		this.sound.stopMusic();
		this.sound.pauseChime();
		this.updatePauseButton();
	}

	resume() {
		if (!this.isPaused) {
			return;
		}
		this.isPaused = false;
		this.lastFrameTime = performance.now();
		this.setMessage(this.messageBeforePause);
		this.sound.startMusic(this.stage);
		this.sound.pauseChime();
		this.updatePauseButton();
	}

	showPausedMessage() {
		this.setMessage(`ひとやすみ中${this.isMaxPower ? "\n★ MAX POWER ★" : ""}\n${this.isGamepadConnected ? "Start" : "P / ⏸"} で つづける`);
	}

	updatePauseButton() {
		this.pauseButton.textContent = this.isPaused ? "▶" : "⏸";
		this.pauseButton.setAttribute("aria-label", this.isPaused ? "Resume" : "Pause");
	}

	/**
	 * Keys (and gamepad buttons) pressed while paused are checked for the Konami code.
	 * @param {string} key - a key name such as "ArrowUp" or a lower-case letter
	 * @returns {boolean} true when the key was used here (and must not reach the game)
	 */
	handlePausedInput(key) {
		if (!KONAMI_CODE.includes(key)) {
			return false;
		}
		this.recentPausedKeys = [...this.recentPausedKeys, key].slice(-KONAMI_CODE.length);
		const entered = this.recentPausedKeys.join();
		if (KONAMI_CODES.some((code) => code.join() === entered)) {
			this.recentPausedKeys = [];
			this.activateMaxPower();
		}
		return true;
	}

	activateMaxPower() {
		this.isMaxPower = true;
		this.sound.maxPower();
		this.showPausedMessage();
	}

	// ----- Camera -----
	fitCamera() {
		const aspect = window.innerWidth / window.innerHeight;
		const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
		const halfHeight = (VIEW_TOP_Y - VIEW_BOTTOM_Y) / 2 + 0.4;
		// The whole stage stays in view, even on a phone held upright: every cause has to be found.
		const minHalfWidth = Math.max(MIN_HALF_VIEW_WIDTH, this.levelWidth / 2 + 0.6);
		this.cameraDistance = Math.max(halfHeight / tanHalfFov, minHalfWidth / (tanHalfFov * aspect));
		this.halfViewWidth = this.cameraDistance * tanHalfFov * aspect;
		this.camera.aspect = aspect;
		this.camera.updateProjectionMatrix();
		this.cameraX = this.clampCameraX(this.cameraX);
		this.placeCamera(0, 0);
	}

	clampCameraX(x) {
		const margin = this.halfViewWidth - 0.6;
		if (this.levelWidth <= margin * 2) {
			return this.levelWidth / 2;
		}
		return THREE.MathUtils.clamp(x, margin, this.levelWidth - margin);
	}

	placeCamera(swayX, swayY) {
		this.camera.position.set(this.cameraX + swayX, VIEW_CENTER_Y - this.cameraDistance * 0.12 + swayY, this.cameraDistance);
		this.camera.lookAt(this.cameraX, VIEW_CENTER_Y, 0);
		this.camera.updateMatrixWorld();
	}

	screenToField(clientX, clientY) {
		this.pointer.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
		this.raycaster.setFromCamera(this.pointer, this.camera);
		const point = new THREE.Vector3();
		return this.raycaster.ray.intersectPlane(this.fieldPlane, point) ?? point;
	}

	// ----- State -----
	startStage() {
		this.clearEffects();
		if (this.balls.length > 0) {
			this.ballIntroFrom.copy(this.balls[0].position);
		}
		const startX = this.levelWidth / 2;
		this.paddleX = startX;
		this.paddleTargetX = startX;
		this.cameraX = this.clampCameraX(startX);
		this.placeCamera(0, 0);
		this.resetBalls();
		this.resetCoins();
		this.stageTime = 0;
		this.sound.startMusic(this.stage);
		this.setState("intro");
		this.showToast(this.stage.name);
	}

	clearEffects() {
		this.wideTime = 0;
		this.guardTime = 0;
		this.beamTime = 0;
		for (const item of this.items) {
			this.disposeItem(item);
		}
		this.items = [];
		for (const beam of this.beams) {
			this.scene.remove(beam.mesh);
		}
		this.beams = [];
		this.clearMinions();
	}

	clearMinions() {
		for (const minion of this.minions) {
			minion.sprite.visible = false;
		}
		this.minions = [];
	}

	setState(state) {
		this.state = state;
		this.stateTime = 0;
		const isTouch = matchMedia("(pointer: coarse)").matches;
		switch (state) {
			case "intro":
				this.combo = 0;
				this.setMessage("");
				break;
			case "ready":
				this.setMessage(
					`${this.stage.hint} ➜\n` +
						(this.isGamepadConnected
							? "Ⓐ で スタート · Start で ひとやすみ"
							: isTouch
								? "タップで スタート"
								: "クリック / スペースで スタート\nP ひとやすみ · M おと · Esc おわる"),
				);
				break;
			case "playing":
				this.setMessage("");
				break;
			case "stageClear":
				this.setMessage(
					`${this.stage.name} クリア！ ✨\n\n${this.stage.lesson}\n\nクリックで ${STAGES[this.stageIndex + 1].name} へ`,
				);
				break;
			case "complete":
				// The three pillars come together at the end (Q08).
				this.setMessage(
					`ぜんぶ クリア！ 🎉\n\n${this.stage.lesson}\n\n` +
						`🧴 くすり ・ 🧼 スキンケア ・ 🏠 あっかよういん\n3つの ちからで はだを まもろう\n\n` +
						`つるスベ ${this.score.toLocaleString()}${this.isMaxPower ? " (MAX POWER)" : ""}\n\n` +
						`あそんで くれて ありがとう！ なんでも きいてね！\nクリックで もういちど · Esc おわる`,
				);
				break;
			case "over":
				// Not a failure, just a break: play continues from this stage.
				this.setMessage(`ひとやすみ しよう 🍵\nつるスベ ${this.score.toLocaleString()}\nクリックで この ステージから もういちど · Esc おわる`);
				break;
		}
		this.updateHud();
	}

	setMessage(text) {
		this.messageBox.textContent = text;
	}

	showToast(text) {
		this.toast.textContent = text;
		this.toast.classList.remove("is-visible");
		void this.toast.offsetWidth;
		this.toast.classList.add("is-visible");
		clearTimeout(this.toastTimer);
		this.toastTimer = setTimeout(() => this.toast.classList.remove("is-visible"), TOAST_DURATION_MS);
	}

	updateHud() {
		this.coinLabel.textContent = `✨ ${this.coinCount}`;
		this.livesLabel.textContent = "♥".repeat(Math.max(this.lives, 0));
		this.stageLabel.textContent = `${this.stageIndex + 1}/${STAGES.length}`;
		this.comboLabel.textContent = this.combo >= 2 ? `COMBO ×${this.combo}` : "";
		const { boss } = this;
		const bossText = boss && boss.hitPoints > 0 ? `ダニ大王 ${"▮".repeat(boss.hitPoints)}${"▯".repeat(boss.maxHitPoints - boss.hitPoints)}` : "";
		if (this.bossLabel.textContent !== bossText) {
			this.bossLabel.textContent = bossText;
		}
	}

	/** How many causes are left to clear (stages 1 and 2). */
	updateProgressLabel() {
		const text = this.stage.boss ? "" : `のこり ${this.remainingCauses}`;
		if (this.progressLabel.textContent !== text) {
			this.progressLabel.textContent = text;
		}
	}

	updateEffectsLabel() {
		// MAX POWER keeps the item effects on for good, so their timers aren't shown.
		const timedEffects = this.isMaxPower
			? []
			: [
					[this.wideTime, this.itemLook("wide").label],
					[this.guardTime, this.itemLook("guard").label],
					[this.beamTime, this.itemLook("beam").label],
				];
		const effects = timedEffects.filter(([time]) => time > 0).map(([time, label]) => `${label} ${Math.ceil(time)}`);
		const text = [...(this.isMaxPower ? ["★ MAX POWER"] : []), ...effects].join(" · ");
		if (this.effectsLabel.textContent !== text) {
			this.effectsLabel.textContent = text;
		}
	}

	launchBall() {
		const [ball] = this.balls;
		const angle = randomBetween(0.2, 0.4);
		ball.velocity.set(Math.sin(angle), Math.cos(angle), 0).multiplyScalar(BALL_LAUNCH_SPEED);
		ball.airTime = 0;
		this.guardTime = Math.max(this.guardTime, LAUNCH_GUARD_DURATION);
		this.sound.launch();
		this.setState("playing");
	}

	// ----- Frame -----
	tick() {
		const now = performance.now();
		const deltaTime = Math.min((now - this.lastFrameTime) / 1000, 1 / 30);
		this.lastFrameTime = now;
		this.pollGamepad();
		if (this.isPaused) {
			this.pipeline.render();
			return;
		}
		this.updateScoreLabel(deltaTime);
		this.updateComboEdge();
		if (this.hitStopTime > 0) {
			this.hitStopTime -= deltaTime;
			this.pipeline.render();
			return;
		}
		this.stateTime += deltaTime;
		this.stageTime += deltaTime;

		this.updateEffects(deltaTime);
		this.updateCamera(deltaTime);
		this.updatePaddle(deltaTime);
		this.updateBallState(deltaTime);
		this.updateBoss(deltaTime);
		this.updateMinions(deltaTime);
		this.updateItemDrops(deltaTime);
		this.updateBeams(deltaTime);
		this.updateItems(deltaTime);
		this.updateBricks(deltaTime);
		this.updateEmbers(deltaTime);
		this.updateMultiplying(deltaTime);
		this.checkAllCleared();
		this.updateLevel(deltaTime);
		this.updateShards(deltaTime);
		this.updateCoins(deltaTime);
		this.updateDust(deltaTime);
		this.updateBallVisuals(deltaTime);
		this.updateProgressLabel();

		this.pipeline.render();
	}

	updateEffects(deltaTime) {
		if (this.isMaxPower) {
			this.wideTime = MAX_POWER_EFFECT_TIME;
			this.guardTime = MAX_POWER_EFFECT_TIME;
			this.beamTime = MAX_POWER_EFFECT_TIME;
		}
		if (this.state === "playing") {
			this.wideTime = Math.max(this.wideTime - deltaTime, 0);
			this.guardTime = Math.max(this.guardTime - deltaTime, 0);
			this.beamTime = Math.max(this.beamTime - deltaTime, 0);
		}
		this.beamCooldown = Math.max(this.beamCooldown - deltaTime, 0);

		const guardBlink = this.guardTime > 0 && this.guardTime < 3 && Math.floor(this.guardTime * 8) % 2 === 0;
		this.guard.visible = this.guardTime > 0 && !guardBlink;
		this.guard.position.x = this.cameraX;
		this.guard.scale.x = this.halfViewWidth * 2 + 2;
		this.guardMaterial.emissiveIntensity = THREE.MathUtils.damp(this.guardMaterial.emissiveIntensity, 2, 6, deltaTime);
		this.updateEffectsLabel();
	}

	/** Gamepad: stick / D-pad move the paddle, the bottom face button acts, Start pauses. */
	pollGamepad() {
		const { isConnected, move, justPressed } = this.gamepad.poll();
		this.isGamepadConnected = isConnected;
		this.gamepadMove = this.isPaused ? 0 : move;
		if (move !== 0) {
			this.pointerClient = null;
		}
		if (justPressed.has("start")) {
			this.togglePause();
		} else if (this.isPaused) {
			for (const button of justPressed) {
				const key = GAMEPAD_CHEAT_KEYS[button];
				if (key) {
					this.handlePausedInput(key);
				}
			}
		} else if (justPressed.has("faceBottom")) {
			this.handleAction();
		}
	}

	updatePaddle(deltaTime) {
		if (this.pointerClient) {
			this.paddleTargetX = this.screenToField(this.pointerClient.x, this.pointerClient.y).x;
		}
		if (this.keysHeld.has("ArrowLeft")) {
			this.paddleTargetX -= PADDLE_KEYBOARD_SPEED * deltaTime;
		}
		if (this.keysHeld.has("ArrowRight")) {
			this.paddleTargetX += PADDLE_KEYBOARD_SPEED * deltaTime;
		}
		this.paddleTargetX += this.gamepadMove * PADDLE_KEYBOARD_SPEED * deltaTime;
		if (this.state === "playing") {
			this.paddleShrink = Math.min(this.paddleShrink + PADDLE_REGROW_PER_SECOND * deltaTime, 1);
		}
		const sizeFactor = (this.wideTime > 0 ? WIDE_FACTOR : 1) * this.paddleShrink;
		this.paddleWidth = THREE.MathUtils.damp(this.paddleWidth, PADDLE_WIDTH * sizeFactor, 8, deltaTime);

		// The paddle stays on screen.
		const viewLimit = this.halfViewWidth - this.paddleWidth / 2 - 0.3;
		this.paddleTargetX = THREE.MathUtils.clamp(this.paddleTargetX, this.cameraX - viewLimit, this.cameraX + viewLimit);
		// ...and between the walls (a wide screen shows more than the stage).
		this.paddleTargetX = THREE.MathUtils.clamp(this.paddleTargetX, this.paddleWidth / 2, Math.max(this.levelWidth - this.paddleWidth / 2, this.paddleWidth / 2));
		const previousX = this.paddleX;
		this.paddleX = THREE.MathUtils.damp(this.paddleX, this.paddleTargetX, 20, deltaTime);
		this.paddleVelocity = (this.paddleX - previousX) / Math.max(deltaTime, 1e-3);
		this.paddle.position.x = this.paddleX;
		this.paddle.scale.x = this.paddleWidth / PADDLE_WIDTH;
		this.paddle.rotation.y = THREE.MathUtils.clamp(this.paddleVelocity * 0.03, -0.5, 0.5);
		this.paddleMaterial.emissiveIntensity = THREE.MathUtils.damp(this.paddleMaterial.emissiveIntensity, 0.8, 6, deltaTime);
		this.paddleMaterial.emissive.setHex(this.paddleShrink < 0.97 ? 0xff9966 : this.isMaxPower ? 0xffcc44 : 0x44bbff);

		for (const emitter of this.beamEmitters) {
			emitter.visible = this.beamTime > 0;
			emitter.position.set(this.paddleX + emitter.userData.side * (this.paddleWidth / 2 - 0.25), PADDLE_Y + 0.3, 0);
		}
	}

	updateBallState(deltaTime) {
		switch (this.state) {
			case "intro": {
				const progress = clamp01(this.stateTime / INTRO_DURATION);
				const [ball] = this.balls;
				ball.position.lerpVectors(this.ballIntroFrom, this.restingBallPosition(), easeOutCubic(progress));
				ball.position.z = Math.sin(progress * Math.PI) * 4;
				ball.spin += deltaTime * 12 * (1 - progress);
				if (progress >= 1) {
					this.setState("ready");
				}
				break;
			}
			case "ready": {
				const [ball] = this.balls;
				ball.position.copy(this.restingBallPosition());
				ball.position.y += Math.sin(this.stateTime * 4) * 0.05;
				break;
			}
			case "playing":
				for (const ball of [...this.balls]) {
					this.stepBall(ball, deltaTime);
				}
				// Once the last hit is in, the stage is won, even if the ball then drops out.
				const isBossDying = this.boss !== null && this.boss.deathTime > 0;
				if (this.state === "playing" && this.balls.length === 0 && !isBossDying) {
					this.loseLife();
				}
				break;
			default:
				break;
		}
	}

	stepBall(ball, deltaTime) {
		// Sub-steps keep a falling ball from tunnelling through bricks.
		const travel = (ball.velocity.length() + GRAVITY * deltaTime) * deltaTime;
		const steps = Math.max(1, Math.ceil(travel / (BALL_RADIUS * 0.5)));
		const stepTime = deltaTime / steps;
		for (let step = 0; step < steps && this.state === "playing"; step++) {
			ball.velocity.y -= GRAVITY * stepTime;
			ball.position.addScaledVector(ball.velocity, stepTime);
			this.collideWithBounds(ball);
			this.collideWithGuard(ball);
			this.collideWithPaddle(ball);
			if (!this.isGhost(ball)) {
				this.collideWithBricks(ball);
			}
			this.extinguishEmbersNear(ball.position.x, ball.position.y, EMBER_REACH);
			this.collideWithBoss(ball);
			if (ball.velocity.length() > BALL_MAX_SPEED) {
				ball.velocity.setLength(BALL_MAX_SPEED);
			}
			if (ball.position.y < BALL_LOST_Y) {
				this.spawnShards(ball.position, LOST_BALL_COLOR, 20, 8);
				this.removeBall(ball);
				if (this.balls.length > 0) {
					this.sound.wall();
				}
				return;
			}
		}
		ball.airTime += deltaTime;
		ball.spin += (ball.velocity.x >= 0 ? -1 : 1) * ball.velocity.length() * deltaTime * 0.6;
	}

	collideWithBounds(ball) {
		const { position, velocity } = ball;
		let hit = false;
		if (position.x - BALL_RADIUS < 0) {
			position.x = BALL_RADIUS;
			velocity.x = Math.abs(velocity.x);
			hit = true;
		} else if (position.x + BALL_RADIUS > this.levelWidth) {
			position.x = this.levelWidth - BALL_RADIUS;
			velocity.x = -Math.abs(velocity.x);
			hit = true;
		}
		if (position.y + BALL_RADIUS > CEILING_Y) {
			position.y = CEILING_Y - BALL_RADIUS;
			velocity.y = -Math.abs(velocity.y);
			hit = true;
		}
		if (hit) {
			this.wallMaterial.emissiveIntensity = 5;
			this.spawnShards(position, BASE_BALL_COLOR, 4, 2);
			this.sound.wall();
		}
	}

	collideWithGuard(ball) {
		const { position, velocity } = ball;
		if (this.guardTime <= 0 || velocity.y >= 0 || position.y - BALL_RADIUS > GUARD_Y + 0.07 || position.y < GUARD_Y - 0.5) {
			return;
		}
		position.y = GUARD_Y + 0.07 + BALL_RADIUS;
		velocity.y = Math.max(Math.abs(velocity.y), BALL_LAUNCH_SPEED * 0.8);
		ball.airTime = 0;
		this.guardMaterial.emissiveIntensity = 6;
		this.spawnShards(position, new THREE.Color(this.itemLook("guard").color), 10, 4);
		this.sound.guard();
	}

	collideWithPaddle(ball) {
		const { position, velocity } = ball;
		if (velocity.y >= 0) {
			return;
		}
		const paddleTop = PADDLE_Y + PADDLE_HEIGHT / 2;
		const reach = this.paddleWidth / 2 + BALL_RADIUS + PADDLE_CATCH_MARGIN;
		const offsetX = position.x - this.paddleX;
		if (position.y - BALL_RADIUS > paddleTop || position.y < PADDLE_Y - PADDLE_HEIGHT || Math.abs(offsetX) > reach) {
			return;
		}
		// Where the ball lands on the paddle decides the direction: right edge = far to the right.
		const aimedAngle = THREE.MathUtils.clamp(offsetX / reach, -1, 1) * MAX_BOUNCE_ANGLE;
		const angle = this.assistAngle(position, aimedAngle);
		velocity.set(Math.sin(angle) * BALL_LAUNCH_SPEED + this.paddleVelocity * PADDLE_VELOCITY_TRANSFER, Math.cos(angle) * BALL_LAUNCH_SPEED, 0);
		position.y = paddleTop + BALL_RADIUS;
		ball.airTime = 0;
		this.combo = 0;
		this.paddleMaterial.emissiveIntensity = 3;
		this.cameraShake += 0.05;
		this.sound.paddle();
		this.updateHud();
	}

	/**
	 * With only a few causes left, bends a paddle bounce part of the way towards the nearest one,
	 * so the end of a stage doesn't drag. Walls and bricks in the way are ignored: it only leans.
	 */
	assistAngle(position, angle) {
		if (this.stage.boss || this.remainingCauses > FEW_LEFT_HIGHLIGHT) {
			return angle;
		}
		const targets = [...this.bricks.filter((brick) => brick.alive && brick.cause !== undefined), ...this.embers];
		if (targets.length === 0) {
			return angle;
		}
		const target = targets.reduce((best, candidate) => (Math.hypot(candidate.x - position.x, candidate.y - position.y) < Math.hypot(best.x - position.x, best.y - position.y) ? candidate : best));
		let bestAngle = angle;
		let bestMiss = Infinity;
		for (let degrees = -55; degrees <= 55; degrees += 1) {
			const candidate = THREE.MathUtils.degToRad(degrees);
			const speedX = Math.sin(candidate) * BALL_LAUNCH_SPEED;
			const speedY = Math.cos(candidate) * BALL_LAUNCH_SPEED;
			const time = Math.abs(speedX) < 1e-3 ? (target.x === position.x ? speedY / GRAVITY : -1) : (target.x - position.x) / speedX;
			if (time <= 0) {
				continue;
			}
			const miss = Math.abs(position.y + speedY * time - (GRAVITY * time * time) / 2 - target.y);
			if (miss < bestMiss) {
				bestMiss = miss;
				bestAngle = candidate;
			}
		}
		return THREE.MathUtils.lerp(angle, bestAngle, FEW_LEFT_AIM_ASSIST);
	}

	collideWithBricks(ball) {
		const { position, velocity } = ball;
		for (const brick of this.bricks) {
			if (!brick.alive || Math.abs(position.x - brick.x) > BRICK_COLLISION_REACH || Math.abs(position.y - brick.y) > BRICK_COLLISION_REACH) {
				continue;
			}
			const closestX = THREE.MathUtils.clamp(position.x, brick.x - brick.halfSize, brick.x + brick.halfSize);
			const closestY = THREE.MathUtils.clamp(position.y, brick.y - brick.halfSize, brick.y + brick.halfSize);
			const distanceX = position.x - closestX;
			const distanceY = position.y - closestY;
			if (distanceX * distanceX + distanceY * distanceY > BALL_RADIUS * BALL_RADIUS) {
				continue;
			}
			const directionX = position.x >= brick.x ? 1 : -1;
			const directionY = position.y >= brick.y ? 1 : -1;
			const overlapX = brick.halfSize + BALL_RADIUS - Math.abs(position.x - brick.x);
			const overlapY = brick.halfSize + BALL_RADIUS - Math.abs(position.y - brick.y);
			const isSideHit = overlapX < overlapY;
			// A brick that breaks from a side hit doesn't push the ball back: it smashes through
			// and keeps travelling, so the stage doesn't feel like it is shoving the player back.
			// With MAX POWER the ball smashes through breaking bricks from any direction.
			const smashesThrough = (isSideHit || this.isMaxPower) && brick.isBreakable && brick.hitPoints === 1;
			if (isSideHit && !smashesThrough) {
				velocity.x = directionX * Math.abs(velocity.x);
				position.x += directionX * overlapX;
			} else if (!isSideHit) {
				velocity.y = directionY * Math.abs(velocity.y);
				position.y += directionY * overlapY;
			}
			if (brick.isBreakable) {
				ball.airTime = Math.min(ball.airTime, GHOST_AFTER_SECONDS - GHOST_DELAY_AFTER_BREAK);
			}
			this.hitBrick(brick, ball.color);
			return;
		}
	}

	collideWithBoss(ball) {
		const { boss } = this;
		if (!boss || boss.hitPoints <= 0) {
			return;
		}
		const offset = ball.position.clone().sub(boss.position);
		const distance = offset.length();
		if (distance > BOSS_RADIUS + BALL_RADIUS || distance === 0) {
			return;
		}
		const normal = offset.divideScalar(distance);
		ball.position.copy(boss.position).addScaledVector(normal, BOSS_RADIUS + BALL_RADIUS);
		const approach = ball.velocity.dot(normal);
		if (approach < 0) {
			ball.velocity.addScaledVector(normal, -2 * approach);
		}
		this.damageBoss(ball.color);
	}

	/**
	 * @param {object} brick
	 * @param {THREE.Color} [ballColor] - tinted with the brick color when a ball hits it
	 * @param {{ isThick?: boolean }} [options] - isThick: hit by ointment put on thickly, which
	 *   gets through a two-step brick at once and leaves no hidden fire
	 */
	hitBrick(brick, ballColor, { isThick = false } = {}) {
		if (!brick.isBreakable) {
			brick.mesh.material.emissiveIntensity = 1.5;
			this.spawnShards(brick.mesh.position, brick.color, 4, 3);
			this.cameraShake += 0.04;
			this.sound.steel();
			return;
		}

		const isTwoStep = brick.kind === "armored";
		if (isTwoStep && isThick) {
			brick.hitPoints = 1;
		}
		brick.hitPoints -= 1;
		this.combo += 1;
		ballColor?.copy(brick.color);
		this.ballLight.intensity = 90;
		this.cameraShake += 0.12;
		const position = brick.mesh.position;
		const isGolden = brick.kind === "golden";
		let points;
		let label = "";

		if (brick.hitPoints > 0) {
			points = (isGolden ? 50 : 5) * this.combo;
			brick.mesh.material.emissiveIntensity = 2.5;
			if (isGolden) {
				this.spawnShards(position, brick.color, SHARDS_PER_BRICK, 6);
				this.spawnCoins(position, GOLDEN_COINS_PER_HIT, 6);
				this.sound.goldenHit();
				this.startHitStop(HIT_STOP.golden);
			} else {
				// The first step of a two-step care (e.g. the futon is dried; now vacuum it).
				label = this.stage.armored.firstHit;
				brick.mesh.material.opacity = brick.baseOpacity * 0.55;
				this.spawnShards(position, brick.color, SHARDS_PER_BRICK / 2, 4);
				this.sound.armor();
				this.sound.brick(this.combo);
				this.startHitStop(HIT_STOP.armored);
			}
		} else {
			brick.alive = false;
			brick.popTime = 0.0001;
			points = isGolden ? JACKPOT_SCORE : (isTwoStep ? 20 : 10) * this.combo;
			if (isTwoStep) {
				label = isThick ? "たっぷり！" : this.stage.armored.broken;
			}
			if (isGolden) {
				this.hitJackpot(position);
			} else if (brick.kind === "ice") {
				this.spawnShards(brick.mesh.position, new THREE.Color(0xcfeeff), SHARDS_PER_BRICK * 1.5, 8);
				this.spawnItem(brick.item, brick.mesh.position);
				this.sound.ice();
			} else {
				this.spawnShards(brick.mesh.position, brick.color, SHARDS_PER_BRICK, 7);
				this.sound.brick(this.combo);
				if (Math.random() < (brick.isSpawned ? SPAWNED_DROP_CHANCE : RANDOM_DROP_CHANCE)) {
					this.spawnItem(this.randomItem(), brick.mesh.position);
				}
				this.leaveHiddenFire(brick, isThick);
			}
			if (!brick.isSpawned) {
				this.spawnCoins(position, COINS_PER_BRICK[brick.kind] ?? 0, 4);
			}
		}
		this.score += points;
		this.showScorePopup(position, points, { isJackpot: isGolden && !brick.alive, label });
		this.announceComboTier();
		this.updateHud();
	}

	/** Shows a lesson as a toast the first time it comes up in a run; later only `laterText` (if any). */
	tellOnce(key, firstText, laterText = "") {
		if (!this.toldLessons.has(key)) {
			this.toldLessons.add(key);
			this.showToast(firstText);
		} else if (laterText !== "") {
			this.showToast(laterText);
		}
	}

	// ----- Stage 1: hidden fires (かくれ炎症) -----
	/**
	 * A fire that was put out may keep smouldering under the skin. It shows as a faint ember
	 * that flares up again unless the ball (or ointment) passes over it once more.
	 */
	leaveHiddenFire(brick, isThick) {
		const rule = this.stage.hiddenFire;
		if (!rule || isThick || brick.isSpawned || brick.cause !== "fire" || Math.random() >= rule.chance) {
			return;
		}
		const group = new THREE.Group();
		const glow = new THREE.Sprite(
			new THREE.SpriteMaterial({ map: this.glowTexture, color: EMBER_COLOR, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
		);
		glow.scale.setScalar(BRICK_SIZE * 1.6);
		const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.getCauseTexture("fire"), transparent: true, opacity: 0.45, depthWrite: false }));
		icon.scale.setScalar(BRICK_SIZE * 0.6);
		group.add(glow, icon);
		group.position.set(brick.x, brick.baseY, -0.2);
		this.scene.add(group);
		// Not armed until every ball has moved away: the hit that left it can't also put it out.
		this.embers.push({ row: brick.row, column: brick.column, x: brick.x, y: brick.baseY, timer: rule.relightSeconds, isArmed: false, group, glow, icon });
		this.tellOnce("hiddenFire", "なかに まだ 火が のこってる！");
	}

	removeEmber(ember) {
		this.scene.remove(ember.group);
		ember.glow.material.dispose();
		ember.icon.material.dispose();
		this.embers.splice(this.embers.indexOf(ember), 1);
	}

	clearEmbers() {
		while (this.embers.length > 0) {
			this.removeEmber(this.embers[0]);
		}
	}

	/** Puts out every hidden fire within `reach` of a point: keeping on after it looks clear pays the most. */
	extinguishEmbersNear(x, y, reach) {
		for (const ember of [...this.embers]) {
			if (!ember.isArmed || Math.hypot(ember.x - x, ember.y - y) > reach) {
				continue;
			}
			const position = ember.group.position;
			this.removeEmber(ember);
			this.score += EMBER_SCORE;
			this.spawnShards(position, EMBER_OUT_COLOR, SHARDS_PER_BRICK, 6);
			this.ballLight.intensity = 90;
			this.cameraShake += 0.15;
			this.startHitStop(HIT_STOP.armored);
			this.sound.emberOut();
			this.showScorePopup(position, EMBER_SCORE, { label: "すぐ やめない！" });
			this.updateHud();
		}
	}

	updateEmbers(deltaTime) {
		const time = performance.now() / 1000;
		for (const ember of [...this.embers]) {
			if (!ember.isArmed) {
				ember.isArmed = this.balls.every((ball) => Math.hypot(ball.position.x - ember.x, ball.position.y - ember.y) > EMBER_REACH);
			}
			// Only embers on screen count down: nobody is sent back for one left far behind.
			const isOnScreen = Math.abs(ember.x - this.cameraX) < this.halfViewWidth + 0.5;
			if (this.state === "playing" && isOnScreen) {
				ember.timer -= deltaTime;
			}
			// It flickers faster and faster as it is about to flare up.
			const urgency = 1 - clamp01(ember.timer / (this.stage.hiddenFire?.relightSeconds ?? 1));
			const flicker = 0.5 + 0.5 * Math.sin(time * (4 + urgency * 20) + ember.column);
			ember.glow.material.opacity = 0.25 + flicker * (0.2 + urgency * 0.4);
			ember.glow.scale.setScalar(BRICK_SIZE * (1.3 + flicker * 0.3 + urgency * 0.4));
			ember.icon.material.opacity = 0.45 + urgency * 0.45;
			if (ember.timer <= 0) {
				this.relightEmber(ember);
			}
		}
	}

	relightEmber(ember) {
		const isBlocked = this.balls.some((ball) => Math.hypot(ball.position.x - ember.x, ball.position.y - ember.y) < SPAWN_CLEARANCE_FROM_BALL) || this.isCellTaken(ember.row, ember.column);
		if (isBlocked) {
			ember.timer = 0.5;
			return;
		}
		const position = ember.group.position.clone();
		this.removeEmber(ember);
		this.bricks.push(this.createBrick({ kind: "cause", cause: "fire", row: ember.row, column: ember.column, isSpawned: true }));
		this.spawnShards(position, EMBER_COLOR, SHARDS_PER_BRICK, 5);
		this.cameraShake += 0.1;
		this.sound.relight();
		this.tellOnce("relight", "また もえてきた！ すぐ やめないで");
	}

	// ----- Stage 2: multiplying germs -----
	isCellTaken(row, column) {
		const x = column + 0.5;
		const y = BRICK_BOTTOM_Y + (ROW_COUNT - 1 - row);
		return this.bricks.some((brick) => brick.alive && (brick.kind === "bubble" ? Math.abs(brick.x - x) < 1 && Math.abs(brick.y - y) < 1.2 : brick.row === row && brick.column === column));
	}

	/**
	 * Germs left alone spread into a free neighbouring cell every few seconds (on screen only):
	 * usually as another germ, sometimes as inflammation (a fire) next to them. They keep spreading
	 * all through the stage, but not while `maxAlive` germs are already on the skin.
	 */
	updateMultiplying(deltaTime) {
		const rule = this.stage.multiplying;
		if (!rule || this.state !== "playing") {
			return;
		}
		this.multiplyTimer += deltaTime;
		if (this.multiplyTimer < rule.intervalSeconds) {
			return;
		}
		this.multiplyTimer = 0;
		const germs = this.bricks.filter((brick) => brick.alive && brick.cause === rule.cause);
		let germCount = germs.length;
		const parents = germs.filter((brick) => Math.abs(brick.x - this.cameraX) < this.halfViewWidth - 0.5).sort(() => Math.random() - 0.5);
		let spawnedThisWave = 0;
		for (const parent of parents) {
			if (spawnedThisWave >= rule.maxPerWave || germCount >= rule.maxAlive) {
				break;
			}
			const cell = this.findFreeNeighbour(parent);
			if (!cell) {
				continue;
			}
			const isInflammation = Math.random() < rule.inflameChance;
			const child = this.createBrick({ kind: "cause", cause: isInflammation ? "fire" : rule.cause, isSpawned: true, ...cell });
			this.bricks.push(child);
			spawnedThisWave += 1;
			if (!isInflammation) {
				germCount += 1;
			}
			this.spawnShards(child.mesh.position, child.color, 8, 3);
			this.showScorePopup(child.mesh.position, 0, { label: isInflammation ? "えんしょう！" : "ふえた！" });
			if (isInflammation) {
				this.tellOnce("inflame", "ぶどうきゅうきんが えんしょうを おこした！");
			}
		}
		if (spawnedThisWave > 0) {
			this.sound.split();
			this.tellOnce("multiply", "ぶどうきゅうきんが ふえた！ はやめに あらおう");
		}
	}

	/** A random free cell next to a brick, clear of the balls. */
	findFreeNeighbour(brick) {
		const neighbours = [
			[0, 1],
			[0, -1],
			[1, 0],
			[-1, 0],
		].sort(() => Math.random() - 0.5);
		for (const [rowStep, columnStep] of neighbours) {
			const row = brick.row + rowStep;
			const column = brick.column + columnStep;
			const x = column + 0.5;
			const y = BRICK_BOTTOM_Y + (ROW_COUNT - 1 - row);
			// Only in the rows a bounce reaches easily, so everything that appears can be cleared.
			const isInside = row >= PLAYABLE_ROWS.top && row <= PLAYABLE_ROWS.bottom && column >= 0 && x < this.levelWidth;
			if (!isInside || this.isCellTaken(row, column)) {
				continue;
			}
			const isNearBall = this.balls.some((ball) => Math.hypot(ball.position.x - x, ball.position.y - y) < SPAWN_CLEARANCE_FROM_BALL);
			if (!isNearBall) {
				return { row, column };
			}
		}
		return undefined;
	}

	hitJackpot(position) {
		this.spawnCoins(position, JACKPOT_COINS, 9);
		for (let burst = 0; burst < 4; burst++) {
			this.spawnShards(position, new THREE.Color().setHSL(0.12 + burst * 0.02, 1, 0.6), 30, 9);
		}
		this.showToast("JACKPOT!!");
		this.sound.jackpot();
		this.cameraShake += 0.6;
		this.startHitStop(HIT_STOP.jackpot);
	}

	// ----- Juice: hit stop, score popups, combo tiers -----
	startHitStop(duration) {
		this.hitStopTime = Math.max(this.hitStopTime, duration);
	}

	/** Projects a field position to CSS pixels. */
	fieldToScreen(position) {
		const projected = this.tempVector.copy(position).project(this.camera);
		return { x: ((projected.x + 1) / 2) * window.innerWidth, y: ((1 - projected.y) / 2) * window.innerHeight };
	}

	/**
	 * A "+points" label that pops out of the brick and floats away; it grows with the combo.
	 * @param {{ isJackpot?: boolean, label?: string }} [options] - label: a short word of praise shown above the points
	 */
	showScorePopup(position, points, { isJackpot = false, label = "" } = {}) {
		if (this.scorePopupCount >= MAX_SCORE_POPUPS) {
			return;
		}
		const { x, y } = this.fieldToScreen(position);
		const popup = document.createElement("div");
		popup.className = isJackpot ? "secret-popup is-jackpot" : "secret-popup";
		const pointsText = points > 0 ? `+${points.toLocaleString()}` : "";
		popup.textContent = [label, pointsText].filter((text) => text !== "").join("\n");
		popup.style.left = `${x}px`;
		popup.style.top = `${y}px`;
		popup.style.setProperty("--popup-scale", String(Math.min(1 + this.combo * 0.07, 2.4)));
		popup.style.color = comboTierFor(this.combo)?.color ?? "#ffffff";
		this.overlay.append(popup);
		this.scorePopupCount += 1;
		popup.addEventListener(
			"animationend",
			() => {
				popup.remove();
				this.scorePopupCount -= 1;
			},
			{ once: true },
		);
	}

	announceComboTier() {
		const tierIndex = COMBO_TIERS.findIndex((tier) => tier.combo === this.combo);
		if (tierIndex < 0) {
			return;
		}
		const tier = COMBO_TIERS[tierIndex];
		this.comboBurst.textContent = tier.label;
		this.comboBurst.style.setProperty("--burst-color", tier.color);
		this.comboBurst.classList.remove("is-visible");
		void this.comboBurst.offsetWidth;
		this.comboBurst.classList.add("is-visible");
		this.sound.comboTier(tierIndex);
		this.startHitStop(HIT_STOP.comboTier);
	}

	/** The screen edge glows in the color of the current combo tier (rainbow at the top tier). */
	updateComboEdge() {
		const tier = comboTierFor(this.combo);
		if (tier === this.shownComboTier) {
			return;
		}
		this.shownComboTier = tier;
		this.comboEdge.classList.toggle("is-active", tier !== undefined);
		this.comboEdge.classList.toggle("is-rainbow", tier === COMBO_TIERS.at(-1));
		if (tier) {
			this.comboEdge.style.setProperty("--edge-color", tier.color);
		}
	}

	/** The score label counts up towards the real score instead of jumping. */
	updateScoreLabel(deltaTime) {
		if (this.displayedScore > this.score) {
			this.displayedScore = this.score;
		} else if (this.displayedScore < this.score) {
			const step = Math.max((this.score - this.displayedScore) * (1 - Math.exp(-SCORE_COUNT_UP_RATE * deltaTime)), 1);
			this.displayedScore = Math.min(this.displayedScore + step, this.score);
		}
		const text = `つるスベ ${Math.round(this.displayedScore).toLocaleString()}`;
		if (this.scoreLabel.textContent !== text) {
			this.scoreLabel.textContent = text;
		}
	}

	// ----- Coins -----
	createCoins() {
		this.coinMesh = new THREE.InstancedMesh(
			new THREE.CylinderGeometry(COIN_RADIUS, COIN_RADIUS, 0.05, 20).rotateX(Math.PI / 2),
			new THREE.MeshStandardMaterial({ color: 0xffcc33, emissive: 0xffaa00, emissiveIntensity: 0.6, metalness: 1, roughness: 0.25 }),
			COIN_POOL_SIZE,
		);
		this.coinMesh.frustumCulled = false;
		const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
		for (let index = 0; index < COIN_POOL_SIZE; index++) {
			this.coinMesh.setMatrixAt(index, hidden);
			this.coins.push({ active: false, age: 0, spin: 0, position: new THREE.Vector3(), velocity: new THREE.Vector3() });
		}
		this.scene.add(this.coinMesh);
	}

	spawnCoins(origin, count, speed) {
		for (let index = 0; index < count; index++) {
			const coin = this.coins[this.nextCoinIndex];
			this.nextCoinIndex = (this.nextCoinIndex + 1) % COIN_POOL_SIZE;
			coin.active = true;
			coin.age = 0;
			coin.spin = randomBetween(6, 14);
			coin.position.copy(origin);
			coin.velocity.set(randomBetween(-1, 1), randomBetween(0.6, 1.6), 0).multiplyScalar(speed * randomBetween(0.5, 1));
		}
	}

	resetCoins() {
		const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
		this.coins.forEach((coin, index) => {
			coin.active = false;
			this.coinMesh.setMatrixAt(index, hidden);
		});
		this.coinMesh.instanceMatrix.needsUpdate = true;
	}

	updateCoins(deltaTime) {
		const paddleTop = PADDLE_Y + PADDLE_HEIGHT / 2;
		this.coins.forEach((coin, index) => {
			if (!coin.active) {
				return;
			}
			coin.age += deltaTime;
			if (coin.age < COIN_SCATTER_TIME) {
				coin.velocity.y -= GRAVITY * deltaTime;
			} else {
				// Homing in on the paddle, faster and faster.
				const towardsPaddle = this.tempVector.set(this.paddleX - coin.position.x, paddleTop - coin.position.y, 0).normalize();
				const homingSpeed = COIN_HOMING_SPEED + coin.age * 20;
				coin.velocity.lerp(towardsPaddle.multiplyScalar(homingSpeed), 1 - Math.exp(-8 * deltaTime));
			}
			coin.position.addScaledVector(coin.velocity, deltaTime);

			const isCaught = coin.age >= COIN_SCATTER_TIME && Math.abs(coin.position.x - this.paddleX) <= this.paddleWidth / 2 + COIN_RADIUS && Math.abs(coin.position.y - paddleTop) <= 0.5;
			if (isCaught) {
				coin.active = false;
				this.collectCoin();
			}
			this.dummy.position.copy(coin.position);
			this.dummy.rotation.set(0, coin.age * coin.spin, 0);
			this.dummy.scale.setScalar(coin.active ? 1 : 0);
			this.dummy.updateMatrix();
			this.coinMesh.setMatrixAt(index, this.dummy.matrix);
		});
		this.coinMesh.instanceMatrix.needsUpdate = true;
	}

	collectCoin() {
		this.coinCount += 1;
		this.score += COIN_SCORE;
		this.paddleMaterial.emissiveIntensity = Math.max(this.paddleMaterial.emissiveIntensity, 1.8);
		const now = performance.now();
		if (now - this.lastCoinSoundAt >= COIN_SOUND_INTERVAL_MS) {
			this.lastCoinSoundAt = now;
			this.sound.coin();
		}
		if (this.coinCount % COINS_PER_EXTRA_LIFE === 0) {
			if (this.lives < MAX_LIVES) {
				this.lives += 1;
				this.showToast(`✨${this.coinCount}こ！ 1UP`);
			} else {
				this.score += 1000;
				this.showToast(`✨${this.coinCount}こ！ +1,000`);
			}
			this.sound.oneUp();
		}
		this.updateHud();
	}

	damageBoss(color) {
		const { boss } = this;
		if (boss.hitCooldown > 0) {
			return;
		}
		boss.hitCooldown = BOSS_HIT_COOLDOWN;
		boss.hitPoints -= 1;
		boss.flash = 1;
		this.score += 30;
		this.cameraShake += 0.2;
		this.spawnShards(boss.position, new THREE.Color(0xff66dd), 14, 6);
		if (color) {
			color.setHex(0xff66dd);
		}
		this.startHitStop(HIT_STOP.boss);
		this.showScorePopup(boss.position, boss.hitPoints > 0 ? 30 : 1030);
		if (boss.hitPoints > 0) {
			this.sound.bossHit();
		} else {
			boss.deathTime = 0.0001;
			this.score += 1000;
			this.clearMinions();
			this.sound.bossDown();
			this.showToast("ダニ大王を やっつけた！");
			for (let burst = 0; burst < 5; burst++) {
				this.spawnShards(boss.position, new THREE.Color().setHSL(0.8 + burst * 0.04, 0.9, 0.65), 40, 10);
			}
			this.cameraShake += 0.8;
		}
		this.updateHud();
	}

	/** Stages 1 and 2 are cleared once every cause is gone, hidden fires included. */
	checkAllCleared() {
		if (this.state === "playing" && !this.stage.boss && this.remainingCauses === 0) {
			this.clearStage();
		}
	}

	clearStage() {
		this.clearEffects();
		while (this.balls.length > 1) {
			this.removeBall(this.balls[this.balls.length - 1]);
		}
		this.celebrate();
		this.sound.stopMusic();
		if (this.stageIndex + 1 < STAGES.length) {
			this.sound.stageClear();
			this.setState("stageClear");
		} else {
			this.sound.allClear();
			reportStats("clearGame");
			this.celebrate();
			this.setState("complete");
		}
	}

	loseLife() {
		this.lives -= 1;
		this.combo = 0;
		this.cameraShake += 0.5;
		this.clearEffects();
		this.sound.loseBall();
		this.createBall(this.restingBallPosition());
		if (this.lives > 0) {
			this.setState("ready");
		} else {
			this.sound.stopMusic();
			this.sound.gameOver();
			this.setState("over");
		}
	}

	celebrate() {
		const palette = CONFETTI_HUES.map((hue) => new THREE.Color().setHSL(hue, 0.9, 0.65));
		for (let burst = 0; burst < 8; burst++) {
			const origin = new THREE.Vector3(this.cameraX + randomBetween(-this.halfViewWidth, this.halfViewWidth), randomBetween(VIEW_CENTER_Y, CEILING_Y), randomBetween(-1, 2));
			this.spawnShards(origin, palette[burst % palette.length], 40, 11);
		}
		this.cameraShake += 0.6;
	}

	// ----- Boss -----
	updateBoss(deltaTime) {
		const { boss } = this;
		if (!boss) {
			return;
		}
		const time = performance.now() / 1000;
		if (boss.deathTime > 0) {
			boss.deathTime += deltaTime;
			const progress = clamp01(boss.deathTime / 0.6);
			this.bossGroup.scale.setScalar(1 + progress * 0.6);
			this.bossShellMaterial.opacity = 0.8 * (1 - progress);
			this.bossGroup.visible = progress < 1;
			if (boss.deathTime >= BOSS_DEATH_SECONDS && this.state === "playing") {
				this.clearStage();
			}
			return;
		}

		// It wanders a little around the top center.
		boss.position.set(this.levelWidth / 2 + Math.sin(this.stageTime * BOSS_SWAY_SPEED) * BOSS_SWAY_X, BOSS_BASE_Y + Math.sin(this.stageTime * 1.3) * BOSS_BOB_Y, 0);
		boss.hitCooldown = Math.max(boss.hitCooldown - deltaTime, 0);
		boss.flash = Math.max(boss.flash - deltaTime * 4, 0);
		this.bossGroup.position.copy(boss.position);
		// Seen from above, as under a microscope: it only tilts a little, so it keeps its mite shape.
		this.bossGroup.rotation.set(Math.sin(time * 0.7) * 0.08, Math.sin(time * 0.5) * 0.12, Math.sin(time * 0.9) * 0.1);
		for (const leg of this.bossLegs) {
			const { side, phase, baseAngle } = leg.userData;
			leg.rotation.z = baseAngle + side * Math.sin(time * 7 + phase) * 0.18;
		}
		const pulse = 1 + Math.sin(time * 3) * 0.02 + boss.flash * 0.12;
		this.bossGroup.scale.setScalar(pulse);
		this.bossShellMaterial.emissiveIntensity = BOSS_GLOW + boss.flash * 3;
		this.bossShellMaterial.opacity = boss.hitCooldown > 0 && Math.floor(boss.hitCooldown * 12) % 2 === 0 ? 0.35 : 0.8;

		if (this.state === "playing") {
			boss.spawnTimer -= deltaTime;
			if (boss.spawnTimer <= 0) {
				const weakness = 1 - boss.hitPoints / boss.maxHitPoints;
				boss.spawnTimer = THREE.MathUtils.lerp(MINION_INTERVAL.full, MINION_INTERVAL.weak, weakness) * randomBetween(0.8, 1.2);
				this.scatterMinion();
			}
		}
	}

	/** The mite king throws out a little mite, which drifts down towards the bar. */
	scatterMinion() {
		const sprite = this.minionPool.find((candidate) => !candidate.visible);
		if (!sprite) {
			return;
		}
		const { boss } = this;
		const position = new THREE.Vector3(boss.position.x + randomBetween(-1.2, 1.2), boss.position.y - 1.4, 0.3);
		const velocity = new THREE.Vector3(randomBetween(-3, 3), randomBetween(0.5, 2.5), 0);
		sprite.visible = true;
		sprite.position.copy(position);
		this.minions.push({ sprite, position, velocity, age: 0 });
		this.bossShellMaterial.emissiveIntensity = 1;
		this.sound.scatter();
	}

	removeMinion(minion) {
		minion.sprite.visible = false;
		this.minions.splice(this.minions.indexOf(minion), 1);
	}

	/** A little mite sucked up by a vacuum (or blown away by fresh air). */
	captureMinion(minion) {
		this.removeMinion(minion);
		this.score += MINION_SCORE;
		this.spawnShards(minion.position, new THREE.Color(0xe9cfa0), 8, 4);
		this.sound.suck();
		this.showScorePopup(minion.position, MINION_SCORE);
		this.tellOnce("suction", "ちかくの ダニも すいこむよ！");
		this.updateHud();
	}

	updateMinions(deltaTime) {
		const paddleTop = PADDLE_Y + PADDLE_HEIGHT / 2;
		for (const minion of [...this.minions]) {
			const { position, velocity } = minion;
			minion.age += deltaTime;
			velocity.y = Math.max(velocity.y - MINION_GRAVITY * deltaTime, -4);
			velocity.x *= Math.exp(-0.8 * deltaTime);

			// The vacuum sucks in the ones that come inside its ring; they don't have to touch it.
			// Once inside, a mite is caught for sure: it spirals into the vacuum (the ring is a promise).
			if (minion.vacuum && !this.balls.includes(minion.vacuum)) {
				minion.vacuum = undefined;
			}
			if (!minion.vacuum && this.state === "playing") {
				minion.vacuum = this.balls.find((ball) => ball.position.distanceTo(position) < SUCTION_RADIUS);
			}
			if (minion.vacuum) {
				position.lerp(minion.vacuum.position, 1 - Math.exp(-SUCTION_PULL * deltaTime));
				if (minion.vacuum.position.distanceTo(position) < BALL_RADIUS + 0.3) {
					this.captureMinion(minion);
				} else {
					minion.sprite.position.copy(position);
					minion.sprite.scale.setScalar(MINION_SIZE * Math.min(minion.vacuum.position.distanceTo(position) / SUCTION_RADIUS + 0.3, 1));
				}
				continue;
			}
			position.addScaledVector(velocity, deltaTime);
			position.x = THREE.MathUtils.clamp(position.x, 0.3, this.levelWidth - 0.3);

			const hitsPaddle = position.y - MINION_SIZE * 0.3 <= paddleTop && position.y >= PADDLE_Y - PADDLE_HEIGHT && Math.abs(position.x - this.paddleX) <= this.paddleWidth / 2 + MINION_SIZE * 0.3;
			if (hitsPaddle) {
				this.removeMinion(minion);
				this.paddleShrink = Math.max(this.paddleShrink * MINION_SHRINK, MIN_PADDLE_SHRINK);
				this.cameraShake += 0.15;
				this.spawnShards(position, new THREE.Color(0xff9966), 12, 4);
				this.sound.itch();
				this.tellOnce("minionHit", "ダニが あたると バーが みじかく なるよ");
				continue;
			}
			if (position.y < BALL_LOST_Y) {
				this.removeMinion(minion);
				continue;
			}
			minion.sprite.position.copy(position);
			// Little legs scurrying: a quick squash and stretch.
			const scurry = Math.sin(minion.age * 18) * 0.08;
			minion.sprite.scale.set(MINION_SIZE * (1 + scurry), MINION_SIZE * (1 - scurry), 1);
		}
	}

	/** Stage 3: now and then an item falls from the top. */
	updateItemDrops(deltaTime) {
		const { boss } = this;
		if (!boss || boss.hitPoints <= 0 || this.state !== "playing") {
			return;
		}
		this.itemDropTimer -= deltaTime;
		if (this.itemDropTimer <= 0) {
			this.itemDropTimer = randomBetween(...this.stage.boss.itemIntervalSeconds);
			this.spawnItem(this.randomItem(), new THREE.Vector3(randomBetween(2, this.levelWidth - 2), CEILING_Y - 0.6, 0));
		}
	}

	// ----- Items -----
	spawnItem(type, origin) {
		const definition = this.itemLook(type);
		const color = new THREE.Color(definition.color);
		const group = new THREE.Group();

		const glow = new THREE.Sprite(
			new THREE.SpriteMaterial({ map: this.glowTexture, color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }),
		);
		glow.scale.setScalar(ITEM_RADIUS * 4);
		const icon = new THREE.Sprite(
			new THREE.SpriteMaterial({ map: this.getEmojiTexture(definition.emoji), transparent: true, depthWrite: false }),
		);
		icon.scale.setScalar(ITEM_RADIUS * 1.9);
		icon.renderOrder = 1;
		const shell = new THREE.Mesh(
			this.itemShellGeometry,
			new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.18, roughness: 0, clearcoat: 1, iridescence: 1, depthWrite: false }),
		);
		shell.renderOrder = 2;
		group.add(glow, icon, shell);
		group.position.copy(origin);
		this.scene.add(group);
		this.items.push({ type, group, icon, glow, shell, age: 0 });
	}

	disposeItem(item) {
		this.scene.remove(item.group);
		item.glow.material.dispose();
		item.icon.material.dispose();
		item.shell.material.dispose();
	}

	updateItems(deltaTime) {
		const paddleTop = PADDLE_Y + PADDLE_HEIGHT / 2;
		this.items = this.items.filter((item) => {
			item.age += deltaTime;
			item.group.position.y -= ITEM_FALL_SPEED * deltaTime;
			item.group.position.z = Math.sin(item.age * 3) * 0.2;
			item.shell.rotation.y += deltaTime * 2;
			item.icon.material.rotation = Math.sin(item.age * 4) * 0.25;
			const { x, y } = item.group.position;

			const caught = y - ITEM_RADIUS <= paddleTop && y + ITEM_RADIUS >= PADDLE_Y - PADDLE_HEIGHT / 2 && Math.abs(x - this.paddleX) <= this.paddleWidth / 2 + ITEM_RADIUS;
			if (caught) {
				this.applyItem(item.type);
				this.spawnShards(item.group.position, new THREE.Color(this.itemLook(item.type).color), 24, 6);
				this.disposeItem(item);
				return false;
			}
			if (y < BALL_LOST_Y) {
				this.disposeItem(item);
				return false;
			}
			return true;
		});
	}

	applyItem(type) {
		this.sound.pickup();
		this.showToast(this.itemLook(type).label);
		this.paddleMaterial.emissiveIntensity = 4;
		switch (type) {
			case "multiBall":
				for (const ball of [...this.balls]) {
					for (const angle of [-0.35, 0.35]) {
						if (this.balls.length >= MAX_BALLS) {
							break;
						}
						const velocity = ball.velocity.clone().applyAxisAngle(Z_AXIS, angle);
						this.createBall(ball.position, velocity);
					}
				}
				break;
			case "wide":
				this.wideTime = WIDE_DURATION;
				this.paddleShrink = 1;
				break;
			case "guard":
				this.guardTime = GUARD_DURATION;
				break;
			case "beam":
				this.beamTime = BEAM_DURATION;
				break;
			case "life":
				this.lives = Math.min(this.lives + 1, MAX_LIVES);
				this.updateHud();
				break;
		}
	}

	// ----- Beam -----
	fireBeam() {
		if (this.beamTime <= 0 || this.beamCooldown > 0) {
			return;
		}
		this.beamCooldown = BEAM_COOLDOWN;
		for (const emitter of this.beamEmitters) {
			const ointment = new THREE.Mesh(this.ointmentGeometry, this.beamMaterial);
			ointment.position.set(emitter.position.x, emitter.position.y + OINTMENT_LENGTH, 0);
			this.scene.add(ointment);
			this.beams.push({ mesh: ointment, age: 0 });
		}
		this.sound.beam();
	}

	updateBeams(deltaTime) {
		this.beams = this.beams.filter((beam) => {
			const position = beam.mesh.position;
			position.y += BEAM_SPEED * deltaTime;
			// Wobbles like a soft blob as it flies.
			beam.age += deltaTime;
			beam.mesh.scale.set(1 + Math.sin(beam.age * 30) * 0.12, 1 - Math.sin(beam.age * 30) * 0.1, 1);
			const tipY = position.y + OINTMENT_TOP;
			this.extinguishEmbersNear(position.x, tipY, OINTMENT_HALF_WIDTH + 0.4);
			for (const minion of [...this.minions]) {
				if (Math.hypot(minion.position.x - position.x, minion.position.y - position.y) < MINION_SIZE * 0.6 + OINTMENT_RADIUS) {
					this.captureMinion(minion);
				}
			}
			const target = this.bricks.find(
				(brick) =>
					brick.alive &&
					Math.abs(position.x - brick.x) <= brick.halfSize + OINTMENT_HALF_WIDTH * 0.5 &&
					tipY >= brick.y - brick.halfSize &&
					position.y <= brick.y + brick.halfSize,
			);
			if (target) {
				// Ointment put on thickly reaches all the way in: no hidden fire is left behind.
				this.hitBrick(target, undefined, { isThick: true });
			}
			const { boss } = this;
			const hitsBoss = !target && boss !== null && boss.hitPoints > 0 && Math.hypot(position.x - boss.position.x, tipY - boss.position.y) < BOSS_RADIUS;
			if (hitsBoss) {
				this.damageBoss();
			}
			if (target || hitsBoss || tipY > CEILING_Y) {
				this.spawnShards(new THREE.Vector3(position.x, Math.min(tipY, CEILING_Y), 0), this.beamMaterial.color, 6, 4);
				this.scene.remove(beam.mesh);
				return false;
			}
			return true;
		});
	}

	// ----- Effects -----
	spawnShards(origin, color, count, speed) {
		const shardColor = color.clone().multiplyScalar(1.6);
		for (let index = 0; index < count; index++) {
			const shardIndex = this.nextShardIndex;
			this.nextShardIndex = (this.nextShardIndex + 1) % SHARD_POOL_SIZE;
			const shard = this.shards[shardIndex];
			shard.maxLife = randomBetween(0.6, 1.3);
			shard.life = shard.maxLife;
			shard.position.copy(origin);
			shard.velocity
				.set(randomBetween(-1, 1), randomBetween(-1, 1), randomBetween(-0.2, 1))
				.normalize()
				.multiplyScalar(randomBetween(0.3, 1) * speed);
			shard.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
			shard.spin.set(randomBetween(-12, 12), randomBetween(-12, 12), randomBetween(-12, 12));
			shard.size = randomBetween(0.6, 1.6);
			this.shardMesh.setColorAt(shardIndex, shardColor);
		}
		this.shardMesh.instanceColor.needsUpdate = true;
	}

	updateShards(deltaTime) {
		for (let index = 0; index < SHARD_POOL_SIZE; index++) {
			const shard = this.shards[index];
			if (shard.life <= 0) {
				continue;
			}
			shard.life -= deltaTime;
			shard.velocity.y -= 6 * deltaTime;
			shard.velocity.multiplyScalar(Math.exp(-1.2 * deltaTime));
			shard.position.addScaledVector(shard.velocity, deltaTime);
			shard.rotation.x += shard.spin.x * deltaTime;
			shard.rotation.y += shard.spin.y * deltaTime;
			shard.rotation.z += shard.spin.z * deltaTime;
			this.dummy.position.copy(shard.position);
			this.dummy.rotation.copy(shard.rotation);
			this.dummy.scale.setScalar(Math.max(shard.life / shard.maxLife, 0) * shard.size);
			this.dummy.updateMatrix();
			this.shardMesh.setMatrixAt(index, this.dummy.matrix);
		}
		this.shardMesh.instanceMatrix.needsUpdate = true;
	}

	updateDust(deltaTime) {
		const time = performance.now() / 1000;
		const bottom = VIEW_BOTTOM_Y - 6;
		const top = VIEW_TOP_Y + 6;
		this.dust.forEach((particle, index) => {
			// Drifts against the travel direction like particles in a flow, and wraps around the camera.
			particle.position.x -= particle.speed * deltaTime;
			particle.position.y += particle.speed * 0.3 * deltaTime;
			if (particle.position.x < this.cameraX - DUST_HALF_RANGE_X) {
				particle.position.x += DUST_HALF_RANGE_X * 2;
			} else if (particle.position.x > this.cameraX + DUST_HALF_RANGE_X) {
				particle.position.x -= DUST_HALF_RANGE_X * 2;
			}
			if (particle.position.y > top) {
				particle.position.y = bottom;
			}
			this.dummy.position.set(particle.position.x, particle.position.y + Math.sin(time * 0.5 + particle.phase) * 0.3, particle.position.z);
			this.dummy.rotation.set(time + particle.phase, time * 0.7, 0);
			this.dummy.scale.setScalar(0.6 + Math.sin(time * 2 + particle.phase) * 0.4);
			this.dummy.updateMatrix();
			this.dustMesh.setMatrixAt(index, this.dummy.matrix);
		});
		this.dustMesh.instanceMatrix.needsUpdate = true;
	}

	updateBricks(deltaTime) {
		const time = performance.now() / 1000;
		// The last few causes pulse, so nobody has to hunt for them.
		const isFewLeft = !this.stage.boss && this.state === "playing" && this.remainingCauses <= FEW_LEFT_HIGHLIGHT;
		const fewLeftPulse = isFewLeft ? 1 + Math.abs(Math.sin(time * 5)) * 0.25 : 1;
		const visibleReach = this.halfViewWidth + 3;
		for (const brick of this.bricks) {
			if (brick.kind === "bubble") {
				brick.y = brick.baseY + Math.sin(this.stageTime * BUBBLE_BOB_SPEED + brick.bobPhase) * BUBBLE_BOB_AMPLITUDE;
				brick.mesh.position.y = brick.y;
			}
			// Bricks far off screen keep their state; there's no need to animate them.
			if (Math.abs(brick.x - this.cameraX) > visibleReach && brick.popTime === 0) {
				continue;
			}
			const material = brick.mesh.material;
			if (brick.alive) {
				const introAppear = this.state === "intro" ? easeOutBack(clamp01((this.stateTime - brick.introDelay) / 0.45)) : 1;
				brick.spawnAge = Math.min(brick.spawnAge + deltaTime, SPAWN_POP_DURATION);
				const appear = introAppear * easeOutBack(brick.spawnAge / SPAWN_POP_DURATION) * (brick.cause !== undefined ? fewLeftPulse : 1);
				brick.mesh.scale.setScalar(Math.max(appear, 0.001));
				brick.mesh.position.z = Math.sin(time * 1.5 + brick.x * 0.6 + brick.baseY * 0.4) * 0.08;
				if (brick.kind === "bubble") {
					// Turning slowly makes the rainbow film shimmer.
					brick.mesh.rotation.set(0.5 + Math.sin(time * 0.9 + brick.bobPhase) * 0.3, Math.sin(time * 1.2 + brick.bobPhase) * 0.7, 0);
				} else {
					brick.mesh.rotation.x = Math.sin(time + brick.x) * 0.05;
				}
				if (brick.icon) {
					brick.icon.rotation.z = Math.sin(time * 2 + brick.x) * 0.15;
				}
				// Golden bricks twinkle, so they stand out from the yellow germ bricks.
				if (brick.kind === "golden" && Math.random() < deltaTime * 4) {
					this.spawnShards(brick.mesh.position, GOLDEN_SPARKLE_COLOR, 1, 1.5);
				}
				const restingGlow =
					{ scenery: 0.15, bubble: 0.12, ice: 0.2, golden: 0.6 + Math.sin(time * 6 + brick.x) * 0.3 }[brick.kind] ??
					(brick.kind === "armored" && brick.hitPoints === brick.maxHitPoints ? 0.3 : 0.12);
				material.emissiveIntensity = THREE.MathUtils.damp(material.emissiveIntensity, restingGlow, 5, deltaTime);
			} else if (brick.popTime > 0) {
				brick.popTime += deltaTime;
				const progress = clamp01(brick.popTime / BRICK_POP_DURATION);
				brick.mesh.scale.setScalar(1 + progress * 0.8);
				material.opacity = brick.baseOpacity * (1 - progress);
				material.emissiveIntensity = 3 * (1 - progress);
				if (brick.edges) {
					brick.edges.material.opacity = 0.9 * (1 - progress);
				}
				if (brick.icon) {
					brick.icon.material.opacity = 1 - progress;
				}
				if (progress >= 1) {
					brick.popTime = 0;
					brick.mesh.visible = false;
				}
			}
		}
	}

	updateLevel(deltaTime) {
		const time = performance.now() / 1000;
		this.wallMaterial.emissiveIntensity = THREE.MathUtils.damp(this.wallMaterial.emissiveIntensity, 1.6, 6, deltaTime);
		this.suctionMaterial.rotation = -time * 2.5;
	}

	updateBallVisuals(deltaTime) {
		const visible = this.state !== "over";
		const showTrail = visible && (this.state === "playing" || this.state === "intro");
		for (const ball of this.balls) {
			ball.group.visible = visible;
			ball.group.position.copy(ball.position);
			ball.photoSprite.material.rotation = Math.sin(ball.spin) * BALL_PICTURE_WOBBLE;
			ball.photoSprite.material.opacity = this.isGhost(ball) ? 0.35 + Math.sin(performance.now() / 80) * 0.15 : 1;
			ball.shell.rotation.set(ball.spin * 0.3, ball.spin, 0);
			ball.color.lerp(BASE_BALL_COLOR, 1 - Math.exp(-2 * deltaTime));
			ball.glow.material.color.copy(ball.color);

			ball.history.unshift(ball.position.clone());
			ball.history.length = Math.min(ball.history.length, (TRAIL_LENGTH + 1) * 2);
			ball.trail.forEach((mesh, index) => {
				// Skip the newest positions so the trail doesn't cover the picture inside the ball.
				const position = ball.history[(index + 1) * 2];
				mesh.visible = showTrail && position !== undefined;
				if (mesh.visible) {
					mesh.position.copy(position);
					mesh.scale.setScalar(1 - index / TRAIL_LENGTH);
					mesh.material.color.copy(ball.color);
				}
			});
		}

		const { leadBall } = this;
		if (leadBall) {
			this.ballLight.color.copy(leadBall.color);
			this.ballLight.position.set(leadBall.position.x, leadBall.position.y, 2.5);
		}
		this.ballLight.intensity = THREE.MathUtils.damp(this.ballLight.intensity, 25, 4, deltaTime);
	}

	updateCamera(deltaTime) {
		// The camera follows the lead ball while it is in play, and stays put otherwise
		// (so the paddle can't carry a resting ball forward).
		const { leadBall } = this;
		if (this.state === "playing" && leadBall) {
			const lead = THREE.MathUtils.clamp(leadBall.velocity.x / BALL_LAUNCH_SPEED, -1, 1) * CAMERA_LEAD;
			const targetX = this.clampCameraX(leadBall.position.x + lead);
			this.cameraX = THREE.MathUtils.damp(this.cameraX, targetX, CAMERA_FOLLOW_RATE, deltaTime);
		}
		this.keyLight.position.set(this.cameraX + 4, 6, 10);
		this.keyLight.target.position.set(this.cameraX, 0, 0);

		this.cameraShake = Math.min(this.cameraShake, 1) * Math.exp(-7 * deltaTime);
		const time = performance.now() / 1000;
		this.placeCamera(Math.sin(time * 0.3) * 0.3 + randomBetween(-1, 1) * this.cameraShake, randomBetween(-1, 1) * this.cameraShake);
	}

	// ----- Teardown -----
	close() {
		if (this.state === "closed") {
			return;
		}
		this.state = "closed";
		this.unbindEvents();
		this.sound.stopMusic();
		this.overlay.classList.remove("is-visible");
		this.photo.style.visibility = "";
		document.documentElement.style.overflow = this.previousOverflow ?? "";
		clearTimeout(this.toastTimer);

		setTimeout(() => {
			if (this.renderer) {
				this.renderer.setAnimationLoop(null);
				this.disposeScene();
				this.pipeline?.dispose();
				this.environmentTarget?.dispose();
				this.pmremGenerator?.dispose();
				this.renderer.dispose();
			}
			for (const texture of this.faceTextures.values()) {
				texture.dispose();
			}
			this.sound.dispose();
			this.overlay.remove();
			this.stylesheet.remove();
			this.resolveClosed();
		}, 500);
	}

	disposeScene() {
		// Shared resources may not be in the scene when nothing uses them right now.
		for (const resource of [
			this.ointmentGeometry,
			this.beamMaterial,
			this.minionMaterial,
			this.suctionMaterial,
			this.ballOutlineMaterial,
			this.bubbleGeometry,
			this.brickIconGeometry,
		]) {
			resource?.dispose();
		}
		this.scene?.traverse((object) => {
			object.geometry?.dispose();
			for (const material of [object.material].flat()) {
				material?.map?.dispose();
				material?.dispose();
			}
		});
	}
}

/**
 * Starts the hidden breakout game on top of the page.
 * Resolves when the player closes the game.
 *
 * @param {{ photo: HTMLImageElement, onStart?: () => void, onProgress?: (fraction: number) => void }} options
 */
export const startBreakout = async ({ photo, onStart = () => {}, onProgress = () => {} }) => {
	const game = new BreakoutGame(photo, onStart, onProgress);
	return game.start();
};
