export const sources = ['Главная', 'Расписание', 'Мобильная панель', 'Услуга', 'Подбор', 'Уточнить стоимость', 'Подсказка', 'Форма']
export function onLeave(d, day) {
  return !!d.leaveStart && day >= d.leaveStart && day <= d.leaveEnd
}
export function hours(d, day) {
  if (onLeave(d, day)) return []
  return d.dates?.[day] ?? d.week?.[(new Date(day + 'T12:00:00').getDay()+6)%7] ?? d.times
}

export const rub = amount => amount.toLocaleString('ru-RU') + ' ₽'

export function timesFor(doctors, doctorId, day) {
  if (doctorId) {
    const doctor = doctors.find(d => d.id === doctorId)
    return doctor ? hours(doctor, day) : []
  }
  return [...new Set(doctors.flatMap(d => hours(d, day)))].sort()
}
