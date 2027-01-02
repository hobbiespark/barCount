// Single source of truth for the barCount version. Shown at the bottom of Settings and attached to every telemetry envelope.
// barCount 버전의 단일 진실 공급원. 설정 맨 아래에 표시하고 모든 텔레메트리 봉투에 붙인다.
//
// Version rules (HobbiesPark 000.MMM.PPP, three zero-padded parts, same scheme as RallyScope):
// 1. major (first 3 digits): raise when the counting model or stored data stops being compatible with earlier versions.
// 2. minor (middle 3 digits): raise when a feature the user can see is added.
// 3. patch (last 3 digits): raise for fixes and internal work that add no feature.
// 버전 규칙 (HobbiesPark 000.MMM.PPP, RallyScope와 같은 3자리 zero-padded 체계):
// 1. major(앞 3자리): 카운트 모델이나 저장 데이터가 이전 버전과 호환되지 않을 때 올린다.
// 2. minor(가운데 3자리): 사용자가 보는 기능을 새로 추가했을 때 올린다.
// 3. patch(뒤 3자리): 기능 추가 없이 고치거나 내부 작업을 했을 때 올린다.
export const APP_VERSION = "000.004.000";
