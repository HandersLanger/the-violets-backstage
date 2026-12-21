// Dates are calendar dates, not elapsed local hours; UTC parsing avoids DST shifts.
export function confirmationDeferred(date,today){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!/^\d{4}-\d{2}-\d{2}$/.test(today||''))return false;
 return (Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000>365;
}
