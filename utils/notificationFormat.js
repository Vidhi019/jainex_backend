function getTimeZone(value) {
  try {
    new Intl.DateTimeFormat('en-IN', { timeZone: value }).format();
    return value;
  } catch {
    return 'Asia/Kolkata';
  }
}

function formatEmailDateTime(value, timeZone) {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: getTimeZone(timeZone),
    timeZoneName: 'short',
  }).format(new Date(value));
}

function formatEmailDate(value, timeZone) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: getTimeZone(timeZone),
  }).format(new Date(value));
}

function buildLocationDetails({ latitude, longitude, accuracy }) {
  const coordinates = `${Number(latitude).toFixed(6)}, ${Number(longitude).toFixed(6)}`;
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
  return `
    <p style="margin:0 0 6px"><strong>Location:</strong> ${coordinates}</p>
    <p style="margin:0 0 6px"><strong>GPS accuracy:</strong> &plusmn;${Math.round(Number(accuracy))} m</p>
    <p style="margin:12px 0 0">
      <a href="${mapUrl}" style="display:inline-block;padding:10px 14px;border-radius:6px;background:#087ea8;color:#ffffff;text-decoration:none;font-weight:bold">
        Open employee location in Google Maps
      </a>
    </p>
  `;
}

function escapeAttribute(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function buildAttendanceSelfieAttachment(selfieUrl) {
  return {
    filename: 'attendance-selfie.jpg',
    path: selfieUrl,
    contentType: 'image/jpeg',
    cid: 'attendance-selfie',
  };
}

function buildAttendanceEmail({ title, employee, dateTime, department, location, selfieUrl, selfieCid = 'attendance-selfie', total }) {
  const safeSelfieUrl = escapeAttribute(selfieUrl);
  const safeSelfieCid = escapeAttribute(selfieCid);
  const rows = [
    ['Employee', employee.employeeId ? `${employee.name} (${employee.employeeId})` : employee.name],
    ...(department ? [['Department', department]] : []),
    ['Date and time', dateTime],
    ...(total ? [['Total working time', total]] : []),
  ];
  const tableRows = rows.map(([label, value]) => `
    <tr>
      <th align="left" style="padding:8px 12px;border:1px solid #e2e8f0;background:#f8fafc">${label}</th>
      <td style="padding:8px 12px;border:1px solid #e2e8f0">${value}</td>
    </tr>
  `).join('');

  return `
    <div style="font-family:Arial,sans-serif;color:#0f172a;max-width:640px">
      <h2 style="margin:0 0 16px;color:#2563eb">${title}</h2>
      <table style="border-collapse:collapse;width:100%;margin-bottom:16px">${tableRows}</table>
      <h3 style="margin:0 0 8px">Attendance location</h3>
      <div style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px">${location}</div>
      <h3 style="margin:20px 0 8px">Attendance selfie</h3>
      <a href="${safeSelfieUrl}">
        <img src="cid:${safeSelfieCid}" alt="Employee attendance selfie" style="display:block;width:100%;max-width:480px;height:auto;border:1px solid #e2e8f0;border-radius:8px">
      </a>
      <p style="margin:8px 0 0"><a href="${safeSelfieUrl}">Open full-size attendance selfie</a></p>
    </div>
  `;
}

module.exports = {
  formatEmailDate,
  formatEmailDateTime,
  buildLocationDetails,
  buildAttendanceEmail,
  buildAttendanceSelfieAttachment,
};
