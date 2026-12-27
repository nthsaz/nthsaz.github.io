/** Everything the player can bind, in the order the controls screen shows it. */
export const ACTIONS = [
  'up', 'down', 'left', 'right', 'camUp', 'camDown', 'camLeft', 'camRight',
  'light', 'heavy', 'block', 'parry', 'dodge', 'heal', 'interact',
  'lock', 'lockPrev', 'lockNext', 'swapWeapon', 'twoHand', 'equipment', 'pause',
] as const;
export type Action = typeof ACTIONS[number];

/** Sticks are fixed on the gamepad, so moving, looking and switching target have no button there. */
export const PAD_ACTIONS = [
  'light', 'heavy', 'block', 'parry', 'dodge', 'heal', 'interact', 'lock', 'swapWeapon', 'twoHand', 'equipment', 'pause',
] as const satisfies readonly Action[];
export type PadAction = typeof PAD_ACTIONS[number];

export const ACTION_NAMES: Record<Action, string> = {
  up: 'Andar para a frente', down: 'Andar para trás', left: 'Andar para a esquerda', right: 'Andar para a direita',
  camUp: 'Câmera para cima', camDown: 'Câmera para baixo', camLeft: 'Câmera para a esquerda', camRight: 'Câmera para a direita',
  light: 'Golpe leve', heavy: 'Golpe pesado', block: 'Bloquear', parry: 'Aparar', dodge: 'Esquivar e correr',
  heal: 'Beber do frasco', interact: 'Interagir', lock: 'Travar a mira', lockPrev: 'Alvo à esquerda', lockNext: 'Alvo à direita',
  swapWeapon: 'Trocar de arma', twoHand: 'Empunhar com as duas mãos', equipment: 'Equipamento', pause: 'Pausar',
};
/** Second line in the controls screen, only where the name alone is not enough. */
export const ACTION_NOTES: Partial<Record<Action, string>> = {
  heavy: 'Segure para carregar', block: 'Segure', dodge: 'Toque para esquivar, segure para correr',
};

/** '' = empty slot. Codes are KeyboardEvent.code, or Mouse0..4, optionally prefixed with 'Shift+'. */
export type KeyMap = Record<Action, [string, string]>;
/** Standard-mapping button index, -1 = empty. */
export type PadMap = Record<PadAction, number>;

export const DEFAULT_KEYS: Readonly<KeyMap> = {
  up: ['KeyW', ''], down: ['KeyS', ''], left: ['KeyA', ''], right: ['KeyD', ''],
  camUp: ['ArrowUp', ''], camDown: ['ArrowDown', ''], camLeft: ['ArrowLeft', ''], camRight: ['ArrowRight', ''],
  light: ['Mouse0', 'KeyJ'], heavy: ['Shift+Mouse0', 'KeyK'], block: ['Mouse2', 'KeyL'], parry: ['KeyF', ''],
  dodge: ['Space', ''], heal: ['KeyR', ''], interact: ['KeyE', ''],
  lock: ['KeyQ', 'Mouse1'], lockPrev: ['KeyZ', ''], lockNext: ['KeyC', ''],
  swapWeapon: ['Tab', 'Digit1'], twoHand: ['KeyG', ''], equipment: ['KeyI', ''], pause: ['Escape', ''],
};
export const DEFAULT_PAD: Readonly<PadMap> = {
  light: 5, heavy: 7, block: 4, parry: 6, dodge: 1, heal: 2, interact: 0, lock: 11, swapWeapon: 15, twoHand: 3, equipment: 8, pause: 9,
};
