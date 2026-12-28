// 화면 배치 고르기. 사용자가 고르는 설정은 없고, 기기와 지금 창의 크기로 정한다.

/** iPadOS의 Safari는 자신을 Mac이라고 알린다. 손가락 여러 개를 받는 Mac은 없으므로 그것으로 가른다. */
export const isIPad = ({ userAgent = '', platform = '', maxTouchPoints = 0 }) =>
  /iPad/.test(`${userAgent} ${platform}`) || (/Mac/.test(platform) && !/iPhone|iPod/.test(userAgent) && maxTouchPoints > 1);

/** 가장 작은 iPad(mini)의 세로 폭이 744px이다. */
const WIDE = 740;
/** iPad가 아니면 가로로 눕힌 휴대폰과 가르기 위해 높이도 본다. */
const TALL = 600;

/** 넓은 배치를 쓸지. iPad라도 화면을 나눠 창이 좁으면 휴대폰 배치가 낫다. */
export const isRoomy = (ipad, width, height) => width >= WIDE && (ipad || height >= TALL);
