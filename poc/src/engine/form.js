// Finds the current position in the song form (chorus and phrases) and the number of bars left until the next change.
// The user sets the starting point. The form is not detected from the audio.
// 곡의 구조(코러스와 프레이즈)에서 지금 자리와 다음 전환까지 남은 마디를 구한다.
// 시작점은 사용자가 정한다. 구조를 소리에서 스스로 알아내지는 않는다.

const mod = (a, n) => ((a % n) + n) % n;

/**
 * sections: the parts that make up one chorus. bars is the number of bars.
 * sections: 한 코러스를 이루는 부분. bars는 마디 수
 */
export const FORMS = {
  phrase8: { label: "8마디 프레이즈", sections: [{ name: "", bars: 8 }], unit: "프레이즈" },
  aaba: {
    label: "32마디 AABA",
    sections: [
      { name: "A1", bars: 8 },
      { name: "A2", bars: 8 },
      { name: "B", bars: 8 },
      { name: "A3", bars: 8 },
    ],
    unit: "코러스",
  },
  blues12: { label: "12마디 블루스, 부기우기", sections: [{ name: "", bars: 12 }], unit: "코러스" },
  phrase4: { label: "4마디 프레이즈", sections: [{ name: "", bars: 4 }], unit: "프레이즈" },
  phrase16: { label: "16마디 프레이즈", sections: [{ name: "", bars: 16 }], unit: "프레이즈" },
  none: { label: "구조 없이 계속 세기", sections: [], unit: "" },
};

/**
 * @param {object} form A value from FORMS.
 *   FORMS의 값
 * @param {number} bar Bar number, where 0 is the first bar of the first chorus. Negative before it.
 *   첫 코러스의 첫 마디를 0으로 하는 마디 번호. 그 앞이면 음수
 */
export function locate(form, bar) {
  if (!form.sections.length) return { shownBar: Math.max(bar, 0) + 1, bars: 0 };
  const total = form.sections.reduce((sum, s) => sum + s.bars, 0);
  let rest = mod(bar, total);
  let index = 0;
  while (rest >= form.sections[index].bars) rest -= form.sections[index++].bars;
  const section = form.sections[index];
  const last = index === form.sections.length - 1;
  return {
    chorus: Math.floor(bar / total) + 1,
    index,
    name: section.name,
    shownBar: rest + 1,
    bars: section.bars,
    // 1 means the change comes on the next beat 1.
    // 1이면 다음 첫 박에서 바뀐다
    barsLeft: section.bars - rest,
    next: last ? `새 ${form.unit}` : form.sections[index + 1].name,
    nextIsTop: last,
  };
}

/**
 * Number of bars to add to move the current bar to section number `target`. The position within the section is kept.
 * 지금 마디를 target번째 부분으로 옮기려면 몇 마디를 더해야 하는지. 부분 안의 자리는 유지한다.
 */
export function barsToSection(form, bar, target) {
  const start = (i) => form.sections.slice(0, i).reduce((sum, s) => sum + s.bars, 0);
  return start(target) - start(locate(form, bar).index);
}
