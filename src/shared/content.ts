import type { ArmorId, AttackMove, BossKind, CharmId, EnemyKind, ShieldId, Stats, WeaponId } from './types';
export const TITLE = 'O Último Dobre';
const m = (id: string, anim: AttackMove['anim'], windup: number, active: number, recovery: number, range: number, arcDeg: number, dmg: number, stamina: number, poise: number, lunge: number, x: Partial<AttackMove> = {}): AttackMove =>
  ({ id, anim, windup, active, recovery, range, arc: arcDeg * Math.PI / 180, dmg, stamina, poise, lunge, parryable: true, ...x });
export interface WeaponDef { id: WeaponId; name: string; desc: string; base: number; /** damage per stat point */ forca: number; destreza: number; light: AttackMove[]; heavy: AttackMove; running: AttackMove; critical: number }
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  espada: { id: 'espada', name: 'Espada do Peregrino', desc: 'Aço simples, honesto. Serve a qualquer mão que ainda tenha para onde ir.', base: 42, forca: 1.2, destreza: 1.2, critical: 2.6,
    light: [m('e1', 'slashR', .2, .13, .27, 2.5, 120, 1, 16, 20, .7), m('e2', 'slashL', .17, .13, .28, 2.5, 120, 1.05, 16, 20, .7), m('e3', 'thrust', .24, .12, .36, 3, 45, 1.25, 18, 26, 1.1)],
    heavy: m('eh', 'overhead', .42, .14, .42, 2.8, 70, 1.75, 28, 45, 1), running: m('er', 'thrust', .2, .16, .4, 3.1, 50, 1.3, 20, 30, 2.4) },
  espadao: { id: 'espadao', name: 'Laje de Ferro', desc: 'Forjada a partir da lápide de um rei. O epitáfio ainda se lê no fio.', base: 78, forca: 2.3, destreza: .3, critical: 2.1,
    light: [m('g1', 'slashR', .42, .18, .46, 3.4, 150, 1, 27, 45, .9), m('g2', 'slashL', .4, .18, .48, 3.4, 150, 1.05, 27, 45, .9), m('g3', 'overhead', .5, .16, .6, 3.5, 60, 1.4, 32, 65, 1)],
    heavy: m('gh', 'slam', .7, .18, .65, 3.8, 90, 2, 42, 95, 1.3), running: m('gr', 'sweep', .4, .2, .6, 3.6, 170, 1.2, 32, 55, 2.3) },
  lamina: { id: 'lamina', name: 'Lâmina da Vigília', desc: 'Curva e fina como a última lua antes do silêncio.', base: 34, forca: .4, destreza: 2.1, critical: 3.1,
    light: [m('l1', 'slashR', .13, .1, .19, 2.4, 130, 1, 12, 13, .8), m('l2', 'slashL', .12, .1, .19, 2.4, 130, 1, 12, 13, .8), m('l3', 'slashR', .12, .1, .2, 2.4, 130, 1.1, 12, 14, .8), m('l4', 'spin', .2, .18, .36, 2.7, 360, 1.4, 18, 24, 1)],
    heavy: m('lh', 'sweep', .34, .12, .34, 3.1, 160, 1.9, 26, 32, 2.6), running: m('lr', 'slashR', .13, .13, .3, 2.8, 140, 1.35, 16, 20, 3) },
  lanca: { id: 'lanca', name: 'Haste do Círio', desc: 'Sustentava uma vela de procissão. A chama se foi; a ponta ficou.', base: 40, forca: .9, destreza: 1.5, critical: 2.5,
    light: [m('s1', 'thrust', .22, .12, .28, 3.9, 32, 1, 16, 18, .7), m('s2', 'thrust', .2, .12, .28, 3.9, 32, 1.05, 16, 18, .7), m('s3', 'sweep', .3, .16, .4, 3.6, 150, 1.15, 21, 28, .5)],
    heavy: m('sh', 'charge', .46, .22, .44, 4.3, 36, 1.8, 30, 42, 2.8), running: m('sr', 'thrust', .2, .2, .42, 4.2, 36, 1.45, 21, 30, 3) },
  martelo: { id: 'martelo', name: 'Badalo Partido', desc: 'Arrancado do primeiro sino. Cada golpe ainda procura a nota perdida.', base: 64, forca: 2, destreza: .2, critical: 1.9,
    light: [m('m1', 'overhead', .38, .14, .4, 2.6, 75, 1, 24, 55, .8), m('m2', 'slashL', .36, .16, .42, 2.7, 130, 1, 24, 50, .8)],
    heavy: m('mh', 'slam', .66, .16, .6, 3.6, 360, 1.7, 38, 110, .8), running: m('mr', 'leap', .42, .16, .6, 3, 110, 1.45, 32, 70, 3) },
  foice: { id: 'foice', name: 'Foice da Abadessa', desc: 'Colhia trigo, depois votos, depois quem os quebrava.', base: 52, forca: 1.1, destreza: 1.7, critical: 2.4,
    light: [m('f1', 'sweep', .3, .18, .34, 3.5, 190, 1, 21, 26, .6), m('f2', 'sweep', .28, .18, .35, 3.5, 190, 1.05, 21, 26, .6), m('f3', 'spin', .34, .24, .46, 3.5, 360, 1.3, 27, 36, .6)],
    heavy: m('fh', 'overhead', .5, .16, .5, 3.8, 60, 2, 32, 50, 1.4), running: m('fr', 'spin', .26, .24, .48, 3.5, 360, 1.3, 26, 34, 2.4) },
};
/** block = fraction of damage negated; stability = fraction of stamina cost negated; parry = active window s */
export const SHIELDS: Record<ShieldId, { id: ShieldId; name: string; desc: string; block: number; stability: number; parry: number; weight: number }> = {
  broquel: { id: 'broquel', name: 'Broquel Rachado', desc: 'Pequeno demais para se esconder. Perfeito para responder.', block: .72, stability: .35, parry: .24, weight: 3 },
  escudo_torre: { id: 'escudo_torre', name: 'Porta de Cripta', desc: 'Foi feita para manter os mortos do lado de dentro.', block: 1, stability: .68, parry: .12, weight: 10 },
};
/** weight changes dodge distance/recovery and stamina regen: total armor+shield <10 light, <20 medium, else heavy */
export const ARMORS: Record<ArmorId, { id: ArmorId; name: string; desc: string; defense: number; poise: number; weight: number }> = {
  trapos: { id: 'trapos', name: 'Mortalha', desc: 'O que vestiram em você da última vez.', defense: 0, poise: 0, weight: 1 },
  peregrino: { id: 'peregrino', name: 'Manto do Peregrino', desc: 'Lã, couro e pó de estrada.', defense: .12, poise: 12, weight: 5 },
  cavaleiro: { id: 'cavaleiro', name: 'Arnês do Juramentado', desc: 'O juramento quebrou antes da armadura.', defense: .3, poise: 42, weight: 14 },
  sineiro: { id: 'sineiro', name: 'Vestes do Sineiro', desc: 'Placas de bronze costuradas em silêncio.', defense: .22, poise: 26, weight: 8 },
};
export const CHARMS: Record<CharmId, { id: CharmId; name: string; desc: string }> = {
  dente: { id: 'dente', name: 'Dente do Coveiro', desc: '+12% de dano.' },
  badalo: { id: 'badalo', name: 'Badalo de Osso', desc: 'Seu eco luta pelo dobro do tempo e causa 50% mais dano.' },
  vela: { id: 'vela', name: 'Vela Inextinta', desc: '+30% de cura do frasco.' },
  raiz: { id: 'raiz', name: 'Raiz Amarga', desc: '+20% de regeneração de fôlego.' },
};
export interface FoeDef { name: string; hp: number; poise: number; radius: number; height: number; speed: number; sight: number; souls: number; moves: AttackMove[]; phase2?: AttackMove[] }
export const ENEMIES: Record<EnemyKind, FoeDef> = {
  penitente: { name: 'Penitente', hp: 105, poise: 30, radius: .45, height: 1.75, speed: 3, sight: 13, souls: 60, moves: [m('p1', 'slashR', .55, .15, .7, 2.2, 100, 24, 0, 20, .8), m('p2', 'overhead', .75, .15, .85, 2.3, 60, 34, 0, 35, 1)] },
  lanceiro: { name: 'Lanceiro Juramentado', hp: 170, poise: 50, radius: .5, height: 1.95, speed: 3.3, sight: 15, souls: 120, moves: [m('n1', 'thrust', .6, .15, .7, 3.6, 35, 33, 0, 25, 1), m('n2', 'sweep', .7, .18, .8, 3.2, 160, 30, 0, 30, .4), m('n3', 'charge', .8, .4, 1, 3.4, 40, 42, 0, 50, 6)] },
  arqueiro: { name: 'Arqueiro Cego', hp: 80, poise: 18, radius: .42, height: 1.8, speed: 3.2, sight: 24, souls: 90, moves: [m('a1', 'shoot', 1, .1, 1.1, 24, 10, 0, 0, 0, 0, { parryable: false, spawn: { kind: 'arrow', count: 1, radius: .35, delay: 0, dmg: 27, pattern: 'bolt' } }), m('a2', 'slashR', .4, .12, .7, 1.9, 90, 16, 0, 12, .5)] },
  guardiao: { name: 'Guardião de Bronze', hp: 390, poise: 110, radius: .85, height: 2.8, speed: 2.4, sight: 14, souls: 320, moves: [m('u1', 'overhead', 1, .18, 1, 3.6, 70, 58, 0, 70, 1.2), m('u2', 'sweep', .85, .2, .95, 3.8, 200, 48, 0, 55, .6), m('u3', 'slam', 1.15, .16, 1.2, 4, 360, 45, 0, 80, 0, { parryable: false, spawn: { kind: 'shockwave', count: 1, radius: 5.5, delay: 0, dmg: 28, pattern: 'self' } })] },
};
export const BOSSES: Record<BossKind, FoeDef & { title: string; reward: { weapon?: WeaponId; charm?: CharmId } }> = {
  coveiro: { name: 'Osório, o Coveiro', title: 'Ele enterrou a cidade inteira. Depois cavou mais uma.', hp: 1150, poise: 160, radius: 1.1, height: 3.6, speed: 3.4, sight: 40, souls: 1800, reward: { charm: 'dente' },
    moves: [m('c1', 'slashR', .7, .18, .55, 4.2, 150, 42, 0, 45, 1.4), m('c2', 'slashL', .5, .18, .7, 4.2, 150, 42, 0, 45, 1.2), m('c3', 'overhead', 1, .16, 1, 4.6, 60, 62, 0, 80, 1.5), m('c4', 'charge', .9, .5, 1, 3.6, 70, 50, 0, 60, 9)],
    phase2: [m('c5', 'slam', 1, .16, 1.1, 4.4, 360, 46, 0, 80, 0, { parryable: false, spawn: { kind: 'gravehand', count: 6, radius: 1.5, delay: .8, dmg: 38, pattern: 'target' } }), m('c6', 'leap', .95, .2, 1.05, 4.6, 360, 58, 0, 90, 8, { parryable: false, spawn: { kind: 'shockwave', count: 1, radius: 7, delay: 0, dmg: 28, pattern: 'self' } })] },
  abadessa: { name: 'Abadessa Inês', title: 'Rezou por todos. Ninguém respondeu. Ela passou a responder.', hp: 1650, poise: 140, radius: .85, height: 3.1, speed: 4.4, sight: 45, souls: 3600, reward: { weapon: 'foice', charm: 'vela' },
    moves: [m('b1', 'sweep', .6, .2, .4, 4.4, 200, 46, 0, 45, 1.6), m('b2', 'spin', .55, .3, .8, 4.4, 360, 46, 0, 45, 1.2), m('b3', 'thrust', .5, .15, .6, 4.8, 40, 50, 0, 40, 3.5), m('b4', 'cast', .9, .2, .8, 26, 30, 0, 0, 0, 0, { parryable: false, spawn: { kind: 'bolt', count: 3, radius: .5, delay: 0, dmg: 34, pattern: 'bolt' } })],
    phase2: [m('b5', 'cast', 1, .2, 1, 26, 360, 0, 0, 0, 0, { parryable: false, spawn: { kind: 'pillar', count: 9, radius: 1.7, delay: 1.1, dmg: 48, pattern: 'ring' } }), m('b6', 'leap', .7, .2, .8, 4.6, 200, 60, 0, 70, 10, { parryable: false })] },
  rei_badalo: { name: 'O Rei sem Badalo', title: 'Enquanto o sino não tocar, nada termina.', hp: 2500, poise: 220, radius: 1.35, height: 4.4, speed: 3.9, sight: 60, souls: 9000, reward: { charm: 'badalo' },
    moves: [m('k1', 'slashR', .7, .2, .45, 5.2, 160, 54, 0, 60, 1.6), m('k2', 'slashL', .5, .2, .5, 5.2, 160, 54, 0, 60, 1.6), m('k3', 'overhead', .95, .18, .9, 5.6, 60, 78, 0, 95, 2), m('k4', 'charge', .85, .5, .9, 4.4, 60, 62, 0, 80, 11), m('k5', 'slam', 1.1, .18, 1.1, 5, 360, 56, 0, 90, 0, { parryable: false, spawn: { kind: 'shockwave', count: 1, radius: 9, delay: 0, dmg: 36, pattern: 'self' } })],
    phase2: [m('k6', 'cast', 1.1, .2, 1, 40, 360, 0, 0, 0, 0, { parryable: false, spawn: { kind: 'pillar', count: 12, radius: 1.8, delay: 1, dmg: 52, pattern: 'target' } }), m('k7', 'spin', .6, .5, .9, 5.4, 360, 58, 0, 70, 5), m('k8', 'leap', .9, .2, 1, 5.2, 360, 72, 0, 100, 12, { parryable: false, spawn: { kind: 'shockwave', count: 1, radius: 9, delay: 0, dmg: 36, pattern: 'self' } })] },
};
export const STAT_NAMES: Record<keyof Stats, { name: string; desc: string }> = {
  vigor: { name: 'Vigor', desc: 'Mais vida' }, folego: { name: 'Fôlego', desc: 'Mais fôlego para atacar, esquivar e bloquear' },
  forca: { name: 'Força', desc: 'Mais dano com armas pesadas' }, destreza: { name: 'Destreza', desc: 'Mais dano com armas ágeis' },
};
export const START_STATS: Stats = { vigor: 8, folego: 8, forca: 8, destreza: 8 };
export const maxHpFor = (s: Stats) => 180 + s.vigor * 20;
export const maxStaminaFor = (s: Stats) => 70 + s.folego * 4;
export const levelCost = (level: number) => Math.floor(120 * Math.pow(1.17, level - 1));
export const upgradeCost = (lvl: number) => ({ souls: 250 * (lvl + 1), bronze: lvl + 1 });
export const weaponDamage = (id: WeaponId, lvl: number, s: Stats) => WEAPONS[id].base * (1 + lvl * .16) + WEAPONS[id].forca * s.forca + WEAPONS[id].destreza * s.destreza;
