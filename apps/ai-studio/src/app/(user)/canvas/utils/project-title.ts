const chineseDigits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

function toChineseNumber(value: number) {
    if (value <= 10) return value === 10 ? "十" : chineseDigits[value];
    if (value < 20) return `十${chineseDigits[value % 10]}`;
    if (value < 100) {
        const tens = Math.floor(value / 10);
        const ones = value % 10;
        return `${chineseDigits[tens]}十${ones ? chineseDigits[ones] : ""}`;
    }
    return String(value);
}

export function createDefaultProjectTitle(index: number) {
    return `项目${toChineseNumber(Math.max(1, index))}`;
}
