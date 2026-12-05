import { useEffect, useState } from 'react';

const prompts = [
  ['en', 'Pick your preferred language'],
  ['ar', 'اختر لغتك المفضّلة'],
  ['zh-Hans', '请选择您偏好的语言'],
  ['hi', 'अपनी पसंदीदा भाषा चुनें'],
  ['es', 'Elige tu idioma preferido'],
  ['fr', 'Choisissez votre langue préférée'],
  ['bn', 'আপনার পছন্দের ভাষা বেছে নিন'],
  ['pt', 'Escolha o seu idioma preferido'],
  ['ru', 'Выберите предпочитаемый язык'],
  ['ur', 'اپنی پسندیدہ زبان منتخب کریں'],
  ['id', 'Pilih bahasa yang Anda inginkan'],
  ['de', 'Wähle deine bevorzugte Sprache'],
  ['ja', 'お好みの言語を選んでください'],
  ['tr', 'Tercih ettiğiniz dili seçin'],
  ['vi', 'Chọn ngôn ngữ bạn muốn sử dụng'],
  ['ko', '선호하는 언어를 선택하세요'],
  ['pa', 'ਆਪਣੀ ਪਸੰਦੀਦਾ ਭਾਸ਼ਾ ਚੁਣੋ'],
  ['te', 'మీకు ఇష్టమైన భాషను ఎంచుకోండి'],
  ['mr', 'तुमच्या पसंतीची भाषा निवडा'],
  ['ta', 'உங்களுக்கு விருப்பமான மொழியைத் தேர்ந்தெடுக்கவும்'],
  ['it', 'Scegli la tua lingua preferita'],
  ['fa', 'زبان دلخواهتان را انتخاب کنید'],
  ['th', 'เลือกภาษาที่คุณต้องการใช้'],
  ['sw', 'Chagua lugha unayopendelea'],
  ['fil', 'Piliin ang gusto mong wika'],
  ['ha', 'Zaɓi yaren da ka fi so'],
  ['yue', '揀你想用嘅語言'],
  ['pcm', 'Choose di language wey you prefer'],
  ['jv', 'Pilih basa sing koksenengi'],
  ['gu', 'તમારી પસંદગીની ભાષા પસંદ કરો'],
];

const promptDuration = 3600;

export function LanguagePicker() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const picker = document.getElementById('languageStep');
    const timer = setInterval(() => {
      if (!picker.hidden) setIndex((current) => (current + 1) % prompts.length);
    }, promptDuration);
    return () => clearInterval(timer);
  }, []);

  const [language, prompt] = prompts[index];
  return (
    <section id="languageStep" aria-labelledby="languageHeading">
      <h1 id="languageHeading" className="language-heading">
        <span key={language} lang={language} dir="auto">
          {prompt}
        </span>
      </h1>
      <div className="language-dropdown">
        <select id="uiLanguage" aria-label="Select language / اختر اللغة" defaultValue="" required>
          <option value="" disabled>
            Select language
          </option>
          <option value="en" lang="en">
            English
          </option>
          <option value="ar" lang="ar" dir="rtl">
            العربية
          </option>
        </select>
      </div>
    </section>
  );
}
