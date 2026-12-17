require('../engine/env_loader');
const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) throw new Error('Missing TELEGRAM_TOKEN or TELEGRAM_CHAT_ID in .env');

async function test() {
    const text = '이것은 테스트 메시지입니다.';
    const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`;
    console.log('Sending to', url);
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text })
    });
    const data = await res.json();
    console.log('Response:', data);
}
test();
