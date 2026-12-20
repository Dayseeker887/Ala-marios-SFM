export const restaurantHours = {
  timeZone: 'America/Santo_Domingo',
  weekdays: [
    { id: 'monday', label: 'Lunes', short: 'Lun', open: null, close: null },
    { id: 'tuesday', label: 'Martes', short: 'Mar', open: null, close: null },
    { id: 'wednesday', label: 'Miércoles', short: 'Mié', open: null, close: null },
    { id: 'thursday', label: 'Jueves', short: 'Jue', open: null, close: null },
    { id: 'friday', label: 'Viernes', short: 'Vie', open: '18:00', close: '23:00' },
    { id: 'saturday', label: 'Sábado', short: 'Sáb', open: '18:00', close: '23:00' },
    { id: 'sunday', label: 'Domingo', short: 'Dom', open: null, close: null }
  ]
};

const dayIndex = { monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6 };
const time = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;

function zonedParts(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: restaurantHours.timeZone,
    weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map(part => [part.type, part.value]));
  return { day: parts.weekday.toLowerCase(), hour: Number(parts.hour), minute: Number(parts.minute), date: `${parts.year}-${parts.month}-${parts.day}` };
}

const minutesOf = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
const timeLabel = value => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(new Date(`2000-01-01T${value}:00Z`));

export function getOpeningStatus(now = new Date()) {
  const current = zonedParts(now);
  const today = restaurantHours.weekdays[dayIndex[current.day]];
  const minute = current.hour * 60 + current.minute;
  const openAt = today.open && minute >= minutesOf(today.open) && minute < minutesOf(today.close);
  if (openAt) return { isOpen: true, label: 'Abierto ahora', nextOpening: '' };
  for (let offset = 0; offset < 7; offset++) {
    const candidate = restaurantHours.weekdays[(dayIndex[current.day] + offset) % 7];
    if (candidate.open && (offset > 0 || minutesOf(candidate.open) > minute)) {
      return { isOpen: false, label: 'Cerrado', nextOpening: `Abre el ${candidate.label.toLowerCase()} a las ${timeLabel(candidate.open)}` };
    }
  }
  throw new Error('No se encontró el próximo horario de apertura.');
}

export const hoursSummary = 'Vie y Sáb · 6:00 PM – 11:00 PM';
export const currentRestaurantDay = (now = new Date()) => zonedParts(now).day;
