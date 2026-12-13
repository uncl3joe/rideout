// Rollen im Terminal: Schlüssel (wie in der Datenbank), Anzeige-Namen und wer was sehen darf.
// Eine Stelle für alles, damit Menü, Server-Prüfungen, Mitarbeiter- und Team-Seite gleich ticken.

// Reihenfolge wie die Karriereleiter (unten → oben), der Eventmanager als eigener Posten am Ende.
export const ROLES = [
  'praktikant',
  'azubi',
  'mechaniker',
  'meister',
  'autohaendler',
  'werkstattleitung',
  'stellv_inhaber',
  'inhaber',
  'eventmanager',
];

export const ROLE_LABEL = {
  praktikant: 'Praktikant',
  azubi: 'Azubi',
  mechaniker: 'Mechaniker',
  meister: 'Meister',
  autohaendler: 'Autohändler',
  werkstattleitung: 'Werkstattleitung',
  stellv_inhaber: 'Stellv. Inhaber',
  inhaber: 'Inhaber',
  eventmanager: 'Eventmanager',
  manager: 'Manager', // alte Rolle, wird nicht mehr vergeben
};

// Leitungsebene: Inhaber, Stellv. Inhaber, Werkstattleitung.
const LEITUNG = ['inhaber', 'stellv_inhaber', 'werkstattleitung'];
// Team: sieht Übersicht, Aufträge, Statistik und die eigenen Provisionen.
const TEAM = [...LEITUNG, 'meister', 'mechaniker', 'eventmanager'];
// Handel: Autohandel, Auktion, Bieter-Check, Tauschbörse.
const HANDEL = [...LEITUNG, 'autohaendler'];

export const isInhaber = (r) => r === 'inhaber';
export const isLeitung = (r) => LEITUNG.includes(r);
export const isTeam = (r) => TEAM.includes(r);
export const isHandel = (r) => HANDEL.includes(r);
// Mein Terminal (Aufträge buchen): alle außer dem Autohändler, der nur den Handel sieht.
export const hasTerminal = (r) => r !== 'autohaendler';

export const roleBadgeClass = (role) =>
  ({
    inhaber: 'inh',
    stellv_inhaber: 'inh',
    werkstattleitung: 'lei',
    manager: 'lei',
    autohaendler: 'han',
    meister: 'mec',
    mechaniker: 'mec',
    eventmanager: 'evt',
    azubi: 'pra',
    praktikant: 'pra',
  })[role] || 'mec';
