import './ui/styles/base.css';
import './ui/styles/hud.css';
import './ui/styles/touch.css';
import './ui/styles/menu.css';
import { createRenderer } from './render';
import { createGame } from './sim';
import { startApp } from './ui/app';

startApp({ createGame, createRenderer });
