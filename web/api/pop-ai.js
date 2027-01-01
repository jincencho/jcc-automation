import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';

export const config = {
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: '8mb'
    }
  }
};

const TEXT_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-3.1-flash-lite'];
const IMAGE_MODELS = ['gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image'];

const THEME_ART_DIRECTIONS = {
  classic:
    'deep Samsung royal navy blue gradient (#0b1438 to #14225a), subtle satin silk waves, refined warm champagne gold light accents (#e3c27a), premium Korean electronics flagship mood',
  luxury:
    'warm ivory champagne marble and soft cream architectural plaster (#faf7f2 to #ece2d2), delicate brushed brass gold geometric light rays (#b89352), Galleria department store VIP invitation aesthetic',
  tech:
    'ultra-dark obsidian midnight navy (#050a18 to #0b1936), subtle cyan-blue holographic glass refraction and soft volumetric neon rim lighting (#38bdf8), futuristic AI home appliance studio mood',
  sale:
    'dramatic rich crimson and ruby red gradient (#8f0a17 to #c4161c), subtle glowing warm gold radial burst bokeh and festive energy ribbons (#fde047), high-impact department store grand sale poster backdrop',
  wedding_editorial:
    'romantic deep plum and velvet burgundy background (#261124 to #481f42), delicate rose-gold champagne bokeh petals and airy translucent silk drapery (#f2c6c2), upscale bridal wedding lookbook editorial mood',
  minimal:
    'clean pure gallery white and soft cool slate mist gradient (#f8fafc to #e2e8f0), minimalist architectural daylight shadow play, subtle cobalt blue accent shimmer (#1428a0), contemporary Scandinavian design studio mood'
};

const ROOM_STYLE_PROMPTS = {
  living:
    'modern luxury Korean apartment living room, warm oak herringbone wood floor, soft natural daylight through sheer linen curtains, neutral travertine stone wall, understated sculptural sofa in background',
  kitchen:
    'upscale contemporary Korean luxury kitchen, seamless matte warm-beige and walnut cabinetry, honed calacatta marble countertop and island, soft architectural recessed lighting',
  dressroom:
    'five-star boutique hotel walk-in dressing room, fluted glass wardrobe doors, warm ambient LED strip lighting, soft pale stone flooring, calm tailored luxury atmosphere',
  showroom:
    'high-end Galleria department store VIP appliance showroom podium, subtle honed limestone pedestal and smooth architectural curved backdrop, dramatic gallery spotlighting and gentle floor reflection',
  minimal_room:
    'bright minimalist white newlywed Korean apartment interior, airy warm daylight, clean matte plaster walls, light birch wood accents, crisp serene editorial styling'
};

const TONE_INSTRUCTIONS = {
  premium: '고급스럽고 절제된 백화점 VIP DM 톤 (신뢰감, 품격, 핵심 혜택 강조)',
  impact: '시선을 단번에 사로잡는 특가 전단 톤 (할인·혜택 임팩트, 직관적이고 경쾌한 문구)',
  subscription: 'AI 구독·케어 서비스의 합리성과 편안함을 강조하는 스마트 라이프 톤',
  wedding: '결혼·혼수·신규 입주 고객의 설렘과 공간 완성을 강조하는 로맨틱·에디토리얼 톤'
};

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

function parseJsonBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    return JSON.parse(req.body);
  }
  return req.body;
}

function formatWon(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '';
  return `${Math.round(v).toLocaleString('ko-KR')}원`;
}

function extractImageFromInteraction(interaction) {
  if (interaction?.output_image?.data) {
    return {
      data: interaction.output_image.data,
      mimeType: interaction.output_image.mime_type || 'image/jpeg'
    };
  }
  for (const step of interaction?.steps || []) {
    if (step?.type !== 'model_output') continue;
    for (const item of step?.content || []) {
      if (item?.type === 'image' && item?.data) {
        return {
          data: item.data,
          mimeType: item.mime_type || 'image/jpeg'
        };
      }
    }
  }
  return null;
}

function isModelUnavailableError(err) {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '').toLowerCase();
  if (status === 404) return true;
  if (
    msg.includes('model') &&
    (msg.includes('not found') || msg.includes('not supported') || msg.includes('unavailable') || msg.includes('does not exist'))
  ) {
    return true;
  }
  return false;
}

function isTransientOrUnavailableError(err) {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '').toLowerCase();
  if (msg.includes('limit: 0') || msg.includes('free tier')) {
    return false;
  }
  if ([404, 429, 500, 502, 503, 504].includes(status)) return true;
  if (
    msg.includes('service_unavailable') ||
    msg.includes('high demand') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('not found') ||
    msg.includes('not supported') ||
    msg.includes('unavailable') ||
    msg.includes('does not exist')
  ) {
    return true;
  }
  return false;
}

async function createTextInteraction(ai, params, timeoutMs = 15_000) {
  let lastErr = null;
  for (const model of TEXT_MODELS) {
    try {
      const interaction = await ai.interactions.create(
        {
          model,
          store: false,
          ...params
        },
        {
          retries: { strategy: 'none' },
          timeout_ms: timeoutMs
        }
      );
      return { interaction, modelUsed: model };
    } catch (err) {
      lastErr = err;
      if (isTransientOrUnavailableError(err)) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error('텍스트 생성 모델을 호출할 수 없습니다.');
}

async function createImageInteraction(ai, params) {
  let lastErr = null;
  for (const model of IMAGE_MODELS) {
    try {
      const interaction = await ai.interactions.create(
        {
          model,
          store: false,
          ...params
        },
        {
          retries: { strategy: 'none' },
          timeout_ms: 45_000
        }
      );
      const extracted = extractImageFromInteraction(interaction);
      if (extracted?.data) {
        return { ...extracted, modelUsed: model };
      }
      lastErr = new Error('AI가 이미지를 반환하지 않았습니다. 다른 키워드로 다시 시도해 주세요.');
    } catch (err) {
      lastErr = err;
      if (isModelUnavailableError(err)) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error('이미지 생성 모델을 호출할 수 없습니다.');
}

function parseJsonSafe(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function mapErrorToKorean(err) {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();

  if (lower.includes('limit: 0') || lower.includes('free tier')) {
    return {
      status: 429,
      error:
        '이미지 생성 모델(Nano Banana)은 Google AI Studio 무료 플랜(Free Tier)에서 제한(limit: 0)되어 있습니다. Google AI Studio(aistudio.google.com)에서 결제 계정(Pay-as-you-go)을 연결하면 AI 배경 생성·쇼룸 연출컷을 바로 사용하실 수 있습니다. (AI 카피 자동 작성은 무료 플랜에서도 즉시 사용 가능)',
      code: 'FREE_TIER_IMAGE_LIMIT'
    };
  }
  if (status === 429 || lower.includes('quota') || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
    return {
      status: 429,
      error: 'AI 호출 한도(쿼터)에 도달했습니다. 잠시 후 다시 시도하거나 Google AI Studio 결제/한도를 확인해 주세요.',
      code: 'RATE_LIMITED'
    };
  }
  if (status === 503 || lower.includes('high demand') || lower.includes('service_unavailable')) {
    return {
      status: 503,
      error: '현재 Gemini AI 서버 요청이 일시적으로 몰려 있습니다. 잠시 후 다시 시도해 주세요.',
      code: 'MODEL_OVERLOADED'
    };
  }
  if (status === 401 || status === 403 || lower.includes('api key not valid') || lower.includes('invalid api key') || lower.includes('permission_denied')) {
    return {
      status: 403,
      error: 'GEMINI_API_KEY가 유효하지 않거나 해당 모델 권한이 없습니다. Vercel 환경 변수의 API 키를 확인해 주세요.',
      code: 'INVALID_API_KEY'
    };
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('abort')) {
    return {
      status: 504,
      error: 'AI 생성 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.',
      code: 'TIMEOUT'
    };
  }
  if (lower.includes('safety') || lower.includes('prohibited') || lower.includes('blocked')) {
    return {
      status: 400,
      error: '안전 정책으로 인해 요청을 처리하지 못했습니다. 다른 표현이나 이미지로 다시 시도해 주세요.',
      code: 'SAFETY_BLOCKED'
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    error: `AI 처리 중 오류가 발생했습니다: ${msg.slice(0, 180)}`,
    code: 'AI_ERROR'
  };
}

async function handleCopyAction(ai, body) {
  const count = Math.min(5, Math.max(1, Number(body.count) || 1));
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, count) : [];
  const itemLines = rawItems
    .map((it, idx) => {
      const parts = [`${idx + 1}. ${it.name || '삼성 가전'}`];
      if (it.model) parts.push(`(모델: ${String(it.model).toUpperCase()})`);
      if (Number(it.qty) > 1) parts.push(`x ${Number(it.qty)}대`);
      if (it.was) parts.push(`정상가 ${formatWon(it.was)}`);
      parts.push(it.sub ? 'AI 구독' : '일반구매');
      if (it.sub && it.fee) parts.push(`월 ${formatWon(it.fee)}${it.months ? `/${it.months}개월` : ''}`);
      return parts.join(' ');
    })
    .join('\n');

  const summary = body.summary && typeof body.summary === 'object' ? body.summary : {};
  const summaryLines = [];
  if (summary.sum) summaryLines.push(`일반구매 정상가 합계: ${formatWon(summary.sum)}`);
  if (summary.pkg) summaryLines.push(`일반구매 패키지 금액: ${formatWon(summary.pkg)}`);
  if (summary.save) summaryLines.push(`일반구매 혜택 금액: ${formatWon(summary.save)}${summary.pct ? ` (${summary.pct}% 할인)` : ''}`);
  if (summary.subSum) summaryLines.push(`구독 정상가 합계: ${formatWon(summary.subSum)}`);
  if (summary.displayMonth) summaryLines.push(`구독 체감 월 납부액: ${formatWon(summary.displayMonth)}`);
  if (summary.effectiveMonths) summaryLines.push(`구독 약정 기간: ${summary.effectiveMonths}개월`);
  if (summary.cardMonthly) summaryLines.push(`제휴카드 월 청구할인: ${formatWon(summary.cardMonthly)}`);
  if (summary.subSaveFinal) summaryLines.push(`구독 총 혜택(정상가 대비): ${formatWon(summary.subSaveFinal)}${summary.subPctFinal ? ` (${summary.subPctFinal}%↓)` : ''}`);
  if (body.pkgCash) summaryLines.push(`일반구매 캐시백: ${formatWon(body.pkgCash)}`);
  if (body.subCash) summaryLines.push(`구독 캐시백: ${formatWon(body.subCash)}`);

  const toneText = TONE_INSTRUCTIONS[body.tone] || TONE_INSTRUCTIONS.premium;

  const userPrompt = [
    `매장: 삼성스토어 진주 / 갤러리아 진주`,
    `행사 월: ${body.month || '이번 달'}`,
    `행사 기간: ${body.period || '행사 기간 내'}`,
    `현재 패키지명: ${body.pkgName || '(미입력)'}`,
    `디자인 테마: ${body.designTheme || 'classic'}`,
    `요청 톤앤매너: ${toneText}`,
    ``,
    `[구성 제품]`,
    itemLines || '(제품 정보 없음)',
    ``,
    `[계산된 금액 및 혜택 정보]`,
    summaryLines.length ? summaryLines.join('\n') : '(금액 정보 없음)',
    ``,
    `위 실제 데이터만 근거로 A3 인쇄용 POP에 들어갈 짧은 한국어 홍보 문구를 JSON으로 작성해 주세요. 제공되지 않은 할인율·금액·사은품은 절대 지어내지 마세요.`
  ].join('\n');

  const { interaction, modelUsed } = await createTextInteraction(ai, {
    system_instruction:
      '당신은 삼성스토어 진주 및 갤러리아 백화점 가전 매장의 수석 리테일 카피라이터입니다. A3 POP 인쇄물에서 멀리서도 한눈에 읽히는 간결하고 고급스러운 한국어 문구만 작성합니다. 과장광고나 입력되지 않은 금액·할인율·사은품 창작을 금지하며, JSON 스키마를 정확히 따릅니다.',
    input: userPrompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          headline: { type: 'string', description: 'A3 POP 큰 제목 (공백 포함 10~18자, 느낌표 남발 금지)' },
          subcopy: { type: 'string', description: 'A3 POP 부제 (공백 포함 14~28자)' },
          benefits: {
            type: 'array',
            items: { type: 'string' },
            description: '이달의 핵심 혜택 문구 2~3줄 (각 26자 이내, 글머리 기호 없이 텍스트만)'
          },
          pkgName: { type: 'string', description: '추천 패키지 이름 (8~16자)' }
        },
        required: ['headline', 'subcopy', 'benefits', 'pkgName']
      }
    }
  });

  const parsed = parseJsonSafe(interaction.output_text);
  const headline = String(parsed?.headline || '').trim();
  const subcopy = String(parsed?.subcopy || '').trim();
  const benefits = Array.isArray(parsed?.benefits)
    ? parsed.benefits.map((b) => String(b || '').replace(/^[•·\-★◆*]\s*/, '').trim()).filter(Boolean).slice(0, 3)
    : [];
  const pkgName = String(parsed?.pkgName || '').trim();

  if (!headline || !subcopy || !benefits.length) {
    throw new Error('AI 카피 응답 형식이 불완전합니다. 다시 시도해 주세요.');
  }

  return {
    success: true,
    headline,
    subcopy,
    benefits,
    pkgName,
    modelUsed
  };
}

async function handleBackgroundAction(ai, body) {
  const keyword = String(body.prompt || '').trim() || '갤러리아 프리미엄 가전 프로모션';
  const themeMood = THEME_ART_DIRECTIONS[body.designTheme] || THEME_ART_DIRECTIONS.classic;
  const monthText = String(body.month || '').trim();

  const fullPrompt = [
    `Create an ultra-clean, high-resolution vertical A3 luxury department store promotional poster background image inspired by: "${keyword}".`,
    monthText ? `Seasonal subtle ambiance hint (do NOT draw any text or dates): ${monthText}.` : '',
    `Color and material mood harmony: ${themeMood}.`,
    `Composition rules: uncluttered open center area suitable for overlaying product cards and typography, softer subtle gradients toward the lower half, rich tasteful lighting vignette around the outer frame, refined luxury retail art direction.`,
    `Strict exclusions: NO text, NO letters, NO Korean or English characters, NO numbers, NO logos, NO brand marks, NO watermarks, NO badges, NO borders, NO human faces, NO home appliances, NO electronics.`
  ]
    .filter(Boolean)
    .join(' ');

  const img = await createImageInteraction(ai, {
    input: fullPrompt,
    response_format: {
      type: 'image',
      aspect_ratio: '3:4',
      image_size: '1K'
    }
  });

  return {
    success: true,
    dataUrl: `data:${img.mimeType};base64,${img.data}`,
    mimeType: img.mimeType,
    modelUsed: img.modelUsed
  };
}

async function handleShowroomAction(ai, body) {
  const imageDataUrl = String(body.imageDataUrl || '');
  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    const err = new Error('변환할 제품 이미지 데이터가 올바르지 않습니다.');
    err.status = 400;
    throw err;
  }

  const inputMime = match[1];
  const inputBase64 = match[2];
  const roomPrompt = ROOM_STYLE_PROMPTS[body.roomStyle] || ROOM_STYLE_PROMPTS.living;
  const productLabel = [body.productName, body.productModel ? String(body.productModel).toUpperCase() : '']
    .filter(Boolean)
    .join(' ');
  const extra = String(body.customPrompt || '').trim();

  const fullPrompt = [
    `Commercial interior product photography edit.`,
    `Take the exact home appliance shown in the provided product photo${productLabel ? ` (${productLabel})` : ''} and place it naturally into a ${roomPrompt}.`,
    extra ? `Additional styling note: ${extra}.` : '',
    `Preserve the EXACT appliance design faithfully: keep its original silhouette, proportions, colors, surface finish, handles, doors, screens, speaker grilles, and buttons unchanged.`,
    `Make the appliance the crisp hero subject occupying roughly 65 to 75 percent of the square frame, grounded realistically with natural contact shadows, soft ambient reflections, and matching warm-neutral commercial daylight.`,
    `Strict exclusions: NO text, NO captions, NO price tags, NO added logos, NO watermarks, NO collage frames, NO duplicate appliances.`
  ]
    .filter(Boolean)
    .join(' ');

  const img = await createImageInteraction(ai, {
    input: [
      { type: 'text', text: fullPrompt },
      { type: 'image', data: inputBase64, mime_type: inputMime }
    ],
    response_format: {
      type: 'image',
      aspect_ratio: '1:1',
      image_size: '1K'
    }
  });

  return {
    success: true,
    dataUrl: `data:${img.mimeType};base64,${img.data}`,
    mimeType: img.mimeType,
    modelUsed: img.modelUsed
  };
}

const VALID_DESIGN_THEMES = ['ssf_7th', 'classic', 'luxury', 'tech', 'sale', 'wedding_editorial', 'minimal'];
const VALID_HEADLINE_STYLES = ['bold', 'serif', 'glow', 'ribbon', 'gradient'];
const VALID_BADGE_STICKERS = ['auto', 'best', 'dept', 'sub', 'hot', 'none'];

async function handleExtractPromoAction(ai, body) {
  const imageDataUrl = String(body.imageDataUrl || '');
  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    const err = new Error('분석할 프로모션 이미지 데이터가 올바르지 않습니다.');
    err.status = 400;
    throw err;
  }

  const inputMime = match[1];
  const inputBase64 = match[2];
  const currentMonth = String(body.currentMonth || '').trim();

  const prompt = [
    `첨부된 삼성스토어/백화점 행사·프로모션 이미지를 분석해서 A3 POP 제작기에 바로 넣을 행사 로고 배지, 문구, 혜택, 테마, 글꼴, 컬러 정보를 JSON으로 추출해 주세요.`,
    currentMonth ? `(현재 설정된 행사 월 참고: ${currentMonth})` : '',
    `규칙:`,
    `1. 이미지에 실제로 적힌 행사명/캠페인 로고 문구, 헤드라인, 부제, 기간, 혜택, 유의사항만 추출하세요. 없는 금액·할인율·사은품은 절대 지어내지 마세요.`,
    `2. promoLogo는 행사 타이틀 로고 배지용 짧은 문구(2~16자, 예: '삼성전자 세일 페스타 7주년', '웨딩 마일리지 기획전', '갤러리아 VIP 초대전')로 추출하세요.`,
    `3. benefits는 글머리 기호 없이 2~3줄(각 28자 이내)로 핵심만 정리하세요.`,
    `4. month나 period가 이미지에 안 보이면 빈 문자열("")로 반환하세요.`,
    `5. recommendedTheme는 이미지의 전반적인 색감·분위기와 가장 잘 어울리는 ssf_7th | classic | luxury | tech | sale | wedding_editorial | minimal 중 하나를 고르세요. (삼성전자 세일 페스타 / 삼세페 / 밝은 화이트 배경 + 블루·에메랄드·라임 클로버 캠페인은 반드시 ssf_7th)`,
    `6. hasHeavyText는 이미지 내부에 큰 글씨·로고·배너 텍스트가 많아 배경으로 그대로 깔면 POP 글자와 겹쳐 보일지 여부를 true/false로 판단하세요.`,
    `7. logoBox는 이미지에서 가장 핵심이 되는 행사/캠페인 그래픽 로고 또는 스타일라이즈드 타이틀 엠블럼 영역의 타이트한 2D 좌표 [ymin, xmin, ymax, xmax] (0~1000 정규화 정수)입니다. 단독으로 작게 있는 기본 SAMSUNG 문구는 제외하고, 행사 로고·타이틀 그래픽이 전혀 없을 때만 [0, 0, 0, 0]을 반환하세요.`,
    `8. logoBgType은 logoBox 내부 배경 특성을 'light' (밝은 단색), 'dark' (어두운 단색), 'complex' (사진·그라데이션 등 복잡함) 중 하나로 분류하세요.`,
    `9. recommendedHeadlineStyle은 이미지의 타이포그래피 분위기에 맞게 gradient (다색 그라데이션 캠페인/삼세페), serif (럭셔리·백화점·웨딩 명조), glow (네온·AI 다크테크), ribbon (강렬한 빨강/노랑 초특가 리본 배너), bold (깔끔한 고딕 임팩트) 중 하나를 고르세요.`,
    `10. recommendedBadgeSticker는 이미지 성격에 맞게 auto | best | dept | sub | hot | none 중 하나를 고르세요.`,
    `11. bgTone은 이미지 전체 배경이 밝은 화이트/파스텔 톤이면 'light', 어두운 톤이면 'dark'로 반환하세요.`,
    `12. paletteColors는 이미지의 핵심 브랜드/포인트 색상 2~3개를 #RRGGBB 6자리 HEX 배열(예: ["#3E75A2", "#66AD7B", "#B3D467"])로 반환하세요. 그라데이션이 있으면 시작색→중간색→끝색 순서로 넣으세요.`
  ]
    .filter(Boolean)
    .join('\n');

  const { interaction, modelUsed } = await createTextInteraction(
    ai,
    {
      system_instruction:
        '당신은 삼성스토어 진주 및 갤러리아 백화점 가전 매장의 리테일 비주얼 디자이너입니다. 프로모션 포스터 이미지에서 캠페인 로고 문구, 핵심 홍보 텍스트, 테마, 글꼴 스타일, 대표 컬러 팔레트를 정확하게 추출하여 지정된 JSON 스키마로만 반환합니다.',
      input: [
        { type: 'text', text: prompt },
        { type: 'image', data: inputBase64, mime_type: inputMime }
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            promoLogo: { type: 'string', description: '상단 행사 로고 배지 문구 (2~16자)' },
            headline: { type: 'string', description: 'A3 POP 큰 제목 (8~20자)' },
            subcopy: { type: 'string', description: 'A3 POP 부제 (10~30자)' },
            month: { type: 'string', description: '이미지에 표기된 행사 월 (없으면 빈 문자열)' },
            period: { type: 'string', description: '이미지에 표기된 행사 기간 (없으면 빈 문자열)' },
            benefits: {
              type: 'array',
              items: { type: 'string' },
              description: '핵심 혜택 문구 2~3줄 (각 28자 이내)'
            },
            notice: { type: 'string', description: '간단한 유의사항 (없으면 빈 문자열)' },
            recommendedTheme: {
              type: 'string',
              description: 'ssf_7th | classic | luxury | tech | sale | wedding_editorial | minimal 중 하나'
            },
            recommendedHeadlineStyle: {
              type: 'string',
              description: 'bold | serif | glow | ribbon | gradient 중 하나'
            },
            recommendedBadgeSticker: {
              type: 'string',
              description: 'auto | best | dept | sub | hot | none 중 하나'
            },
            bgTone: {
              type: 'string',
              description: 'light | dark 중 하나'
            },
            paletteColors: {
              type: 'array',
              items: { type: 'string' },
              description: '포스터 대표 포인트/그라데이션 색상 #RRGGBB 2~3개'
            },
            hasHeavyText: {
              type: 'boolean',
              description: '배경 이미지 자체에 큰 텍스트가 많이 들어있는지 여부'
            },
            logoBox: {
              type: 'array',
              items: { type: 'integer' },
              description: '핵심 행사 로고·타이틀 그래픽의 [ymin, xmin, ymax, xmax] 좌표 (0~1000 정수, 없으면 [0,0,0,0])'
            },
            logoBgType: {
              type: 'string',
              description: 'light | dark | complex 중 하나'
            }
          },
          required: ['promoLogo', 'headline', 'subcopy', 'month', 'period', 'benefits', 'notice', 'recommendedTheme', 'hasHeavyText', 'logoBox', 'logoBgType']
        }
      }
    },
    22_000
  );

  const parsed = parseJsonSafe(interaction.output_text);
  const promoLogo = String(parsed?.promoLogo || '').replace(/^[•·\-★◆*]\s*/, '').trim().slice(0, 22);
  const headline = String(parsed?.headline || '').trim();
  const subcopy = String(parsed?.subcopy || '').trim();
  const month = String(parsed?.month || '').trim();
  const period = String(parsed?.period || '').trim();
  const notice = String(parsed?.notice || '').trim();
  const benefits = Array.isArray(parsed?.benefits)
    ? parsed.benefits
        .map((b) => String(b || '').replace(/^[•·\-★◆*]\s*/, '').trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];
  const rawTheme = String(parsed?.recommendedTheme || '').trim();
  const recommendedTheme = VALID_DESIGN_THEMES.includes(rawTheme) ? rawTheme : 'classic';
  const rawHeadlineStyle = String(parsed?.recommendedHeadlineStyle || '').trim();
  const recommendedHeadlineStyle = VALID_HEADLINE_STYLES.includes(rawHeadlineStyle) ? rawHeadlineStyle : '';
  const rawBadgeSticker = String(parsed?.recommendedBadgeSticker || '').trim();
  const recommendedBadgeSticker = VALID_BADGE_STICKERS.includes(rawBadgeSticker) ? rawBadgeSticker : '';
  const rawBgTone = String(parsed?.bgTone || '').trim().toLowerCase();
  const bgTone = rawBgTone === 'light' || rawBgTone === 'dark' ? rawBgTone : '';
  const paletteColors = Array.isArray(parsed?.paletteColors)
    ? parsed.paletteColors
        .map((c) => String(c || '').trim().toLowerCase())
        .filter((c) => /^#[0-9a-f]{6}$/.test(c))
        .slice(0, 3)
    : [];
  const hasHeavyText = Boolean(parsed?.hasHeavyText);
  let logoBox = null;
  if (Array.isArray(parsed?.logoBox) && parsed.logoBox.length === 4) {
    const nums = parsed.logoBox.map((n) => Math.round(Number(n)));
    if (nums.every((n) => Number.isFinite(n))) {
      const ymin = Math.min(1000, Math.max(0, nums[0]));
      const xmin = Math.min(1000, Math.max(0, nums[1]));
      const ymax = Math.min(1000, Math.max(0, nums[2]));
      const xmax = Math.min(1000, Math.max(0, nums[3]));
      if (ymax - ymin >= 15 && xmax - xmin >= 15) {
        logoBox = [ymin, xmin, ymax, xmax];
      }
    }
  }
  const rawBgType = String(parsed?.logoBgType || '').trim();
  const logoBgType = ['light', 'dark', 'complex'].includes(rawBgType) ? rawBgType : 'light';

  return {
    success: true,
    promoLogo,
    headline,
    subcopy,
    month,
    period,
    benefits,
    notice,
    recommendedTheme,
    recommendedHeadlineStyle,
    recommendedBadgeSticker,
    bgTone,
    paletteColors,
    hasHeavyText,
    logoBox,
    logoBgType,
    modelUsed
  };
}

async function verifyPaidAiPassword(body) {
  const providedPw = String(body?.aiPassword || '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .trim();
  if (!providedPw) {
    return {
      ok: false,
      code: 'AI_AUTH_REQUIRED',
      error: '유료 AI 기능(배경 생성·쇼룸 연출)은 관리자 비밀번호가 필요합니다.'
    };
  }

  // 1차: Supabase 서버 측 마스터 비밀번호 검증 (홈페이지 관리자 모드 변경사항 실시간 반영 + 5회 오류 잠금)
  const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://nuptkcozqdwirafrbfyx.supabase.co';
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_qEjEObM6m8ICxhY2d62Nog_-WIVl4A5';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/verify_admin_slot_pw?apikey=${supabaseKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot_id: 'pop_admin', input_pw: providedPw }),
      signal: controller.signal
    });
    if (rpcRes.ok) {
      const data = await rpcRes.json();
      if (data && data.ok === true) {
        return { ok: true };
      }
      if (data?.locked) {
        const mins = Math.max(1, Math.ceil((Number(data.retry_after_sec) || 900) / 60));
        return {
          ok: false,
          code: 'AI_AUTH_LOCKED',
          error: `비밀번호 오입력 누적으로 잠시 잠겼습니다. 약 ${mins}분 후 다시 시도해 주세요.`
        };
      }
      return {
        ok: false,
        code: 'AI_AUTH_INVALID',
        error:
          typeof data?.remaining_attempts === 'number'
            ? `유료 AI 비밀번호가 일치하지 않습니다. (남은 시도 ${data.remaining_attempts}회)`
            : '유료 AI 비밀번호가 일치하지 않습니다.'
      };
    }
  } catch (_) {
    // Supabase 일시 장애 시 아래 환경변수 폴백 검증 사용
  } finally {
    clearTimeout(timer);
  }

  const requiredPw = String(process.env.POP_AI_ADMIN_PW || '1207').trim();
  const a = Buffer.from(requiredPw, 'utf8');
  const b = Buffer.from(providedPw, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      code: 'AI_AUTH_INVALID',
      error: '유료 AI 비밀번호가 일치하지 않습니다.'
    };
  }
  return { ok: true };
}

export default async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST 요청만 지원합니다.', code: 'METHOD_NOT_ALLOWED' });
  }

  let body;
  try {
    body = parseJsonBody(req);
  } catch (_) {
    return res.status(400).json({ error: '요청 JSON 형식이 올바르지 않습니다.', code: 'INVALID_JSON' });
  }

  const action = String(body?.action || '').trim();

  if (action === 'verify_pw') {
    const auth = await verifyPaidAiPassword(body);
    if (!auth.ok) {
      return res.status(401).json({ error: auth.error, code: auth.code });
    }
    return res.status(200).json({ success: true });
  }

  if (action === 'background' || action === 'showroom') {
    const auth = await verifyPaidAiPassword(body);
    if (!auth.ok) {
      return res.status(401).json({ error: auth.error, code: auth.code });
    }
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error:
        '서버에 GEMINI_API_KEY가 아직 설정되지 않았습니다. Vercel 프로젝트(jcc-band) Settings → Environment Variables에 GEMINI_API_KEY를 추가한 뒤 재배포해 주세요.',
      code: 'MISSING_API_KEY'
    });
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 45_000, retryOptions: { attempts: 1 } }
  });

  try {
    let result;
    if (action === 'copy') {
      result = await handleCopyAction(ai, body);
    } else if (action === 'extract_promo') {
      result = await handleExtractPromoAction(ai, body);
    } else if (action === 'background') {
      result = await handleBackgroundAction(ai, body);
    } else if (action === 'showroom') {
      result = await handleShowroomAction(ai, body);
    } else {
      return res.status(400).json({
        error: `지원하지 않는 AI 작업입니다: ${action || '(빈 값)'}`,
        code: 'INVALID_ACTION'
      });
    }
    return res.status(200).json(result);
  } catch (err) {
    const mapped = mapErrorToKorean(err);
    console.error('[pop-ai]', action, mapped.code, String(err?.message || '').slice(0, 200));
    return res.status(mapped.status).json({ error: mapped.error, code: mapped.code });
  }
}
