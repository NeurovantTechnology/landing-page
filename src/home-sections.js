import './styles/home-sections.css';
import { mountMissionControlStatus } from './redesign/mission-control.js';

const mission = document.querySelector('[data-home-mission]');
if (mission instanceof HTMLElement) mountMissionControlStatus(mission);
