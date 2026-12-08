// The festive season: 1 December to 6 January (Twelfth Night), local time.
// Settings → Appearance can switch the decorations off.
export const isFestiveSeason = (date = new Date()) => {
  const month = date.getMonth(); // 0 = January
  const day = date.getDate();
  return month === 11 || (month === 0 && day <= 6);
};
