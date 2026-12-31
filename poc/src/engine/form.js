// Finds the current position in the song form (chorus and phrases) and the number of bars left until the next change.
// The user sets the starting point. Automatic analysis only suggests a form and position.
// 곡의 구조(코러스와 프레이즈)에서 지금 자리와 다음 전환까지 남은 마디를 구한다.
// 시작점은 사용자가 정한다. 자동 찾기는 구조와 현재 구간을 제안한다.

const mod = (a, n) => ((a % n) + n) % n;

export function danceCount({ bar, beat }) {
  return mod(bar, 2) * 4 + beat;
}

/**
 * sections: the parts that make up one chorus. bars is the number of bars.
 * unit: "phrase" or "chorus". The screen turns these keys into words in the selected language.
 * sections: 한 코러스를 이루는 부분. bars는 마디 수
 * unit: "phrase"나 "chorus". 화면에서 고른 언어의 말로 바꿔 보여 준다.
 */
export const FORMS = {
  phrase8: { sections: [{ name: "", bars: 8 }], unit: "phrase" },
  aaba: {
    sections: [
      { name: "A1", bars: 8 },
      { name: "A2", bars: 8 },
      { name: "B", bars: 8 },
      { name: "A3", bars: 8 },
    ],
    unit: "chorus",
  },
  blues12: { sections: [{ name: "", bars: 12 }], unit: "chorus" },
  phrase4: { sections: [{ name: "", bars: 4 }], unit: "phrase" },
  phrase12: { sections: [{ name: "", bars: 12 }], unit: "phrase" },
  phrase16: { sections: [{ name: "", bars: 16 }], unit: "phrase" },
  none: { sections: [], unit: "" },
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
    // Empty when a new phrase or chorus starts next.
    // 다음에 새 프레이즈나 코러스가 시작되면 빈 값
    next: last ? "" : form.sections[index + 1].name,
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
