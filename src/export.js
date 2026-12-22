// Строковый формат сохраняет знак + в телефонах и исключает выполнение формул.
const xml = value => String(value ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function workbook(rows) {
  const values = [['Создана','Имя','Телефон','Услуга','Врач','Дата','Время','Статус','Звонок МСК','Источник','Тема звонка','Расчёт','Сумма ₽'],
    ...rows.map(r=>[r.created,r.name,r.phone,r.service,r.doctor,r.appointment?.day,r.appointment?.time,r.status,
      r.mode==='call' ? r.callback || 'Как можно скорее' : '',r.source,
      r.askPrice || r.source==='Уточнить стоимость' ? 'Уточнить стоимость' : '',
      r.quote && (r.quote.demo ? 'Демо · ' : '') + r.quote.description,r.quote?.total])]
  return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Заявки"><Table>' +
    values.map(row=>'<Row>'+row.map(v=>'<Cell><Data ss:Type="String">'+xml(v)+'</Data></Cell>').join('')+'</Row>').join('')+
    '</Table></Worksheet></Workbook>'
}
export function download(rows) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([workbook(rows)], {type:'application/vnd.ms-excel'}))
  a.download = 'Мега Мед — заявки.xml'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
