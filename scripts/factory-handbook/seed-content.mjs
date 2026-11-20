#!/usr/bin/env node
/**
 * Seed factory handbook YAML content for docs/factory-handbook/content/.
 * Run: node scripts/factory-handbook/seed-content.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/factory-handbook');
const CONTENT = path.join(ROOT, 'content');
const YAML_OPTS = { lineWidth: 120, noRefs: true, quotingType: '"', forceQuotes: false };

function L(en, hi, kn, or) {
  return { en, hi, kn, or };
}

function LA(en, hi, kn, or) {
  return { en, hi, kn, or };
}

function trRows(rows) {
  const out = { en: [], hi: [], kn: [], or: [] };
  for (const [en, hi, kn, or] of rows) {
    out.en.push({ symptom: en[0], cause: en[1], action: en[2] });
    out.hi.push({ symptom: hi[0], cause: hi[1], action: hi[2] });
    out.kn.push({ symptom: kn[0], cause: kn[1], action: kn[2] });
    out.or.push({ symptom: or[0], cause: or[1], action: or[2] });
  }
  return out;
}

function photo(pathRel, caption, callouts = []) {
  return {
    path: pathRel,
    caption,
    callouts: callouts.map(([x, y, label]) => ({ x, y, label })),
  };
}

function sections(data) {
  return {
    purpose: data.purpose,
    ppe: data.ppe,
    safetyZones: data.safetyZones,
    startupChecklist: data.startupChecklist,
    shutdownChecklist: data.shutdownChecklist,
    dailyInspection: data.dailyInspection,
    operationSteps: data.operationSteps,
    commonMistakes: data.commonMistakes,
    correctPractice: data.correctPractice,
    qualityCheckpoints: data.qualityCheckpoints,
    troubleshooting: data.troubleshooting,
    emergency: data.emergency,
    ...(data.signoff ? { signoff: data.signoff } : {}),
  };
}

function writeYaml(relPath, data) {
  const filePath = path.join(CONTENT, relPath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, yaml.dump(data, YAML_OPTS), 'utf8');
  return relPath;
}

// ---------------------------------------------------------------------------
// i18n
// ---------------------------------------------------------------------------

const I18N = {
  en: {
    cover: {
      title: 'Factory Operations Handbook',
      subtitle: 'Machine SOPs, safety, quality & onboarding — Lamna Plus production floor',
      language: 'English',
      revision: 'Revision',
      disclaimer:
        'Controlled document. Follow site-specific lockout/tagout and supervisor instructions. Report hazards immediately.',
      brand: 'Lamna Plus',
    },
    toc: {
      title: 'Contents',
      onboarding: '30 / 60 / 90 Day Onboarding',
      career: 'Career Progression Matrix',
      hardwareGuide: 'Hardware & Fittings Guide',
      nesting: 'Nesting & Panel Labeling',
      safetyForm: 'Safety Incident Report',
      attendance: 'Attendance & Conduct Policy',
    },
    labels: {
      specs: 'Technical Specifications',
      ppe: 'Required PPE',
      safetyZones: 'Safety Zones & Exclusions',
      startup: 'Startup Checklist',
      shutdown: 'Shutdown Checklist',
      dailyInspection: 'Daily Pre-Shift Inspection',
      operation: 'Standard Operating Procedure',
      commonMistakes: 'Common Mistakes',
      quality: 'Quality Checkpoints',
      troubleshooting: 'Troubleshooting Guide',
      signoff: 'Operator Sign-Off',
      symptom: 'Symptom',
      cause: 'Probable Cause',
      action: 'Corrective Action',
      do: 'Do',
      dont: "Don't",
      level: 'Level',
      role: 'Role',
      skills: 'Core Skills',
      promotion: 'Promotion Criteria',
      operator: 'Operator Name',
      date: 'Date',
      supervisor: 'Supervisor',
      shift: 'Shift',
      emergency: 'Emergency Actions',
    },
    onboarding: { day30: 'First 30 Days', day60: 'Days 31–60', day90: 'Days 61–90' },
    laminate: {
      subtitle: 'Quick-reference laminate — post at machine',
      footer: 'Report defects, near-misses, and maintenance needs to shift supervisor before next run.',
    },
    forms: { checklist: 'Inspection Checklist' },
    factoryDosDonts: { title: 'Factory-Wide Do\'s & Don\'ts' },
  },
  hi: {
    cover: {
      title: 'फैक्ट्री संचालन हैंडबुक',
      subtitle: 'मशीन SOP, सुरक्षा, गुणवत्ता और ऑनबोर्डिंग — लमना प्लस उत्पादन फर्श',
      language: 'हिन्दी',
      revision: 'संशोधन',
      disclaimer:
        'नियंत्रित दस्तावेज़। साइट-विशिष्ट लॉकआउट/टैगआउट और सुपरवाइज़र निर्देशों का पालन करें। खतरों की तुरंत सूचना दें।',
      brand: 'लमना प्लस',
    },
    toc: {
      title: 'विषय सूची',
      onboarding: '30 / 60 / 90 दिन ऑनबोर्डिंग',
      career: 'करियर प्रगति मैट्रिक्स',
      hardwareGuide: 'हार्डवेयर और फिटिंग्स गाइड',
      nesting: 'नेस्टिंग और पैनल लेबलिंग',
      safetyForm: 'सुरक्षा घटना रिपोर्ट',
      attendance: 'उपस्थिति और आचरण नीति',
    },
    labels: {
      specs: 'तकनीकी विशिष्टताएँ',
      ppe: 'आवश्यक PPE',
      safetyZones: 'सुरक्षा क्षेत्र और प्रतिबंध',
      startup: 'स्टार्टअप चेकलिस्ट',
      shutdown: 'शटडाउन चेकलिस्ट',
      dailyInspection: 'दैनिक प्री-शिफ्ट निरीक्षण',
      operation: 'मानक संचालन प्रक्रिया',
      commonMistakes: 'सामान्य गलतियाँ',
      quality: 'गुणवत्ता जांच बिंदु',
      troubleshooting: 'समस्या निवारण गाइड',
      signoff: 'ऑपरेटर हस्ताक्षर',
      symptom: 'लक्षण',
      cause: 'संभावित कारण',
      action: 'सुधारात्मक कार्रवाई',
      do: 'करें',
      dont: 'न करें',
      level: 'स्तर',
      role: 'भूमिका',
      skills: 'मुख्य कौशल',
      promotion: 'पदोन्नति मानदंड',
      operator: 'ऑपरेटर का नाम',
      date: 'दिनांक',
      supervisor: 'सुपरवाइज़र',
      shift: 'शिफ्ट',
      emergency: 'आपातकालीन कार्रवाई',
    },
    onboarding: { day30: 'पहले 30 दिन', day60: 'दिन 31–60', day90: 'दिन 61–90' },
    laminate: {
      subtitle: 'त्वरित संदर्भ लैमिनेट — मशीन पर लगाएँ',
      footer: 'अगली रन से पहले दोष, निकट-चूक और रखरखाव की जरूरत शिफ्ट सुपरवाइज़र को बताएँ।',
    },
    forms: { checklist: 'निरीक्षण चेकलिस्ट' },
    factoryDosDonts: { title: 'फैक्ट्री-व्यापी करें और न करें' },
  },
  kn: {
    cover: {
      title: 'ಕಾರ್ಖಾನೆ ಕಾರ್ಯಾಚರಣೆ ಕೈಪಿಡಿ',
      subtitle: 'ಯಂತ್ರ SOP, ಸುರಕ್ಷತೆ, ಗುಣಮಟ್ಟ ಮತ್ತು ಆನ್‌ಬೋರ್ಡಿಂಗ್ — ಲಮ್ನಾ ಪ್ಲಸ್ ಉತ್ಪಾದನಾ ತಲ',
      language: 'ಕನ್ನಡ',
      revision: 'ಪರಿಷ್ಕರಣೆ',
      disclaimer:
        'ನಿಯಂತ್ರಿತ ದಾಖಲೆ. ಸೈಟ್-ನಿರ್ದಿಷ್ಟ ಲಾಕ್‌ಔಟ್/ಟ್ಯಾಗ್‌ಔಟ್ ಮತ್ತು ಮೇಲ್ವಿಚಾರಕ ಸೂಚನೆಗಳನ್ನು ಅನುಸರಿಸಿ. ಅಪಾಯಗಳನ್ನು ತಕ್ಷಣ ವರದಿ ಮಾಡಿ.',
      brand: 'ಲಮ್ನಾ ಪ್ಲಸ್',
    },
    toc: {
      title: 'ವಿಷಯ ಸೂಚಿ',
      onboarding: '30 / 60 / 90 ದಿನ ಆನ್‌ಬೋರ್ಡಿಂಗ್',
      career: 'ವೃತ್ತಿ ಪ್ರಗತಿ ಮ್ಯಾಟ್ರಿಕ್ಸ್',
      hardwareGuide: 'ಹಾರ್ಡ್‌ವೇರ್ ಮತ್ತು ಫಿಟ್ಟಿಂಗ್‌ಗಳ ಮಾರ್ಗದರ್ಶಿ',
      nesting: 'ನೆಸ್ಟಿಂಗ್ ಮತ್ತು ಪ್ಯಾನಲ್ ಲೇಬಲಿಂಗ್',
      safetyForm: 'ಸುರಕ್ಷತಾ ಘಟನೆ ವರದಿ',
      attendance: 'ಹಾಜರಾತಿ ಮತ್ತು ನಡವಳಿಕೆ ನೀತಿ',
    },
    labels: {
      specs: 'ತಾಂತ್ರಿಕ ವಿಶೇಷಣಗಳು',
      ppe: 'ಅಗತ್ಯ PPE',
      safetyZones: 'ಸುರಕ್ಷತಾ ವಲಯಗಳು ಮತ್ತು ನಿಷೇಧಗಳು',
      startup: 'ಸ್ಟಾರ್ಟಪ್ ಪರಿಶೀಲನಾಪಟ್ಟಿ',
      shutdown: 'ಶಟ್‌ಡೌನ್ ಪರಿಶೀಲನಾಪಟ್ಟಿ',
      dailyInspection: 'ದೈನಂದಿನ ಪ್ರಿ-ಶಿಫ್ಟ್ ಪರಿಶೀಲನೆ',
      operation: 'ಪ್ರಮಾಣಿತ ಕಾರ್ಯಾಚರಣೆ ವಿಧಾನ',
      commonMistakes: 'ಸಾಮಾನ್ಯ ತಪ್ಪುಗಳು',
      quality: 'ಗುಣಮಟ್ಟ ಪರಿಶೀಲನಾ ಬಿಂದುಗಳು',
      troubleshooting: 'ಸಮಸ್ಯೆ ನಿವಾರಣೆ ಮಾರ್ಗದರ್ಶಿ',
      signoff: 'ಆಪರೇಟರ್ ಸಹಿ',
      symptom: 'ಲಕ್ಷಣ',
      cause: 'ಸಂಭಾವ್ಯ ಕಾರಣ',
      action: 'ಸರಿಪಡಿಸುವ ಕ್ರಮ',
      do: 'ಮಾಡಿ',
      dont: 'ಮಾಡಬೇಡಿ',
      level: 'ಮಟ್ಟ',
      role: '\u0CB0\u0CCB\u0CB2\u0CCD',
      skills: 'ಮುಖ್ಯ ಕೌಶಲ್ಯಗಳು',
      promotion: 'ಪದೋನ್ನತಿ ಮಾನದಂಡ',
      operator: 'ಆಪರೇಟರ್ ಹೆಸರು',
      date: 'ದಿನಾಂಕ',
      supervisor: 'ಮೇಲ್ವಿಚಾರಕ',
      shift: 'ಶಿಫ್ಟ್',
      emergency: 'ತುರ್ತು ಕ್ರಮಗಳು',
    },
    onboarding: { day30: 'ಮೊದಲ 30 ದಿನಗಳು', day60: 'ದಿನ 31–60', day90: 'ದಿನ 61–90' },
    laminate: {
      subtitle: 'ತ್ವರಿತ ಉಲ್ಲೇಖ ಲ್ಯಾಮಿನೇಟ್ — ಯಂತ್ರದ ಬಳಿ ಅಂಟಿಸಿ',
      footer: 'ಮುಂದಿನ ರನ್‌ಗೂ ಮೊದಲು ದೋಷ, ಸಮೀಪ-ತಪ್ಪು ಮತ್ತು ನಿರ್ವಹಣಾ ಅಗತ್ಯಗಳನ್ನು ಶಿಫ್ಟ್ ಮೇಲ್ವಿಚಾರಕರಿಗೆ ತಿಳಿಸಿ.',
    },
    forms: { checklist: 'ಪರಿಶೀಲನಾ ಪಟ್ಟಿ' },
    factoryDosDonts: { title: 'ಕಾರ್ಖಾನೆ-ವ್ಯಾಪಿ ಮಾಡಿ ಮತ್ತು ಮಾಡಬೇಡಿ' },
  },
  or: {
    cover: {
      title: 'ଫ୍ୟାକ୍ଟୋରୀ କାର୍ଯ୍ୟଚାଳନା ହ୍ୟାଣ୍ଡବୁକ୍',
      subtitle: 'ମେସିନ SOP, ସୁରକ୍ଷା, ଗୁଣବତ୍ତା ଏବଂ ଅନବୋର୍ଡିଂ — ଲାମନା ପ୍ଲସ୍ ଉତ୍ପାଦନ ମଞ୍ଚ',
      language: 'ଓଡ଼ିଆ',
      revision: 'ସଂଶୋଧନ',
      disclaimer:
        'ନିୟନ୍ତ୍ରିତ ଦଲିଲ। ସାଇଟ୍-ନିର୍ଦ୍ଦିଷ୍ଟ ଲକ୍‌ଆଉଟ/ଟ୍ୟାଗ୍‌ଆଉଟ ଏବଂ ସୁପରଭାଇଜର ନିର୍ଦ୍ଦେଶ ପାଳନ କରନ୍ତୁ। ବିପଦକୁ ତୁରନ୍ତ ଜଣାନ୍ତୁ।',
      brand: 'ଲାମନା ପ୍ଲସ୍',
    },
    toc: {
      title: 'ବିଷୟତାଲିକା',
      onboarding: '30 / 60 / 90 ଦିନ ଅନବୋର୍ଡିଂ',
      career: 'କ୍ୟାରିୟର ପ୍ରଗତି ମ୍ୟାଟ୍ରିକ୍ସ',
      hardwareGuide: 'ହାର୍ଡୱେର ଏବଂ ଫିଟିଂସ୍ ଗାଇଡ୍',
      nesting: 'ନେଷ୍ଟିଂ ଏବଂ ପ୍ୟାନେଲ୍ ଲେବଲିଂ',
      safetyForm: 'ସୁରକ୍ଷା ଘଟଣା ରିପୋର୍ଟ',
      attendance: 'ଉପସ୍ଥିତି ଏବଂ ଆଚରଣ ନୀତି',
    },
    labels: {
      specs: 'ବୈଷୟିକ ବିଶେଷତା',
      ppe: 'ଆବଶ୍ୟକ PPE',
      safetyZones: 'ସୁରକ୍ଷା ଜୋନ ଏବଂ ନିଷେଧ',
      startup: 'ଷ୍ଟାର୍ଟଅପ୍ ଚେକଲିଷ୍ଟ',
      shutdown: 'ଶଟଡାଉନ୍ ଚେକଲିଷ୍ଟ',
      dailyInspection: 'ଦୈନିକ ପ୍ରି-ଶିଫ୍ଟ ନିରୀକ୍ଷଣ',
      operation: 'ମାନକ କାର୍ଯ୍ୟପ୍ରଣାଳୀ',
      commonMistakes: 'ସାଧାରଣ ଭୁଲ',
      quality: 'ଗୁଣବତ୍ତା ଯାଞ୍ଚ ବିନ୍ଦୁ',
      troubleshooting: 'ସମସ୍ୟା ନିବାରଣ ଗାଇଡ୍',
      signoff: 'ଅପରେଟର୍ ସହି',
      symptom: 'ଲକ୍ଷଣ',
      cause: 'ସମ୍ଭାବ୍ୟ କାରଣ',
      action: 'ସଂଶୋଧନ କାର୍ଯ୍ୟ',
      do: 'କରନ୍ତୁ',
      dont: 'କରନ୍ତୁ ନାହିଁ',
      level: 'ସ୍ତର',
      role: 'ଭୂମିକା',
      skills: 'ମୁଖ୍ୟ ଦକ୍ଷତା',
      promotion: 'ପଦୋନ୍ନତି ମାନଦଣ୍ଡ',
      operator: 'ଅପରେଟର୍ ନାମ',
      date: 'ତାରିଖ',
      supervisor: 'ସୁପରଭାଇଜର',
      shift: 'ଶିଫ୍ଟ',
      emergency: 'ଜରୁରୀକାଳୀନ କାର୍ଯ୍ୟ',
    },
    onboarding: { day30: 'ପ୍ରଥମ 30 ଦିନ', day60: 'ଦିନ 31–60', day90: 'ଦିନ 61–90' },
    laminate: {
      subtitle: 'ଦ୍ରୁତ ସନ୍ଦର୍ଭ ଲାମିନେଟ୍ — ମେସିନ୍‌ରେ ଲଗାନ୍ତୁ',
      footer: 'ପରବର୍ତ୍ତୀ ରନ୍‌ ପୂର୍ବରୁ ତ୍ରୁଟି, ନିକଟ-ଭୁଲ ଏବଂ ରକ୍ଷଣାବେକ୍ଷଣ ଆବଶ୍ୟକତା ଶିଫ୍ଟ ସୁପରଭାଇଜରକୁ ଜଣାନ୍ତୁ।',
    },
    forms: { checklist: 'ନିରୀକ୍ଷଣ ଚେକଲିଷ୍ଟ' },
    factoryDosDonts: { title: 'ଫ୍ୟାକ୍ଟୋରୀ-ବ୍ୟାପୀ କରନ୍ତୁ ଏବଂ କରନ୍ତୁ ନାହିଁ' },
  },
};

// ---------------------------------------------------------------------------
// Shared content
// ---------------------------------------------------------------------------

const SHARED = {
  'onboarding-30-60-90': {
    intro: L(
      'Structured onboarding for new factory operators. Complete each phase with your shift supervisor sign-off.',
      'नए फैक्ट्री ऑपरेटरों के लिए संरचित ऑनबोर्डिंग। प्रत्येक चरण अपने शिफ्ट सुपरवाइज़र के हस्ताक्षर के साथ पूरा करें।',
      'ಹೊಸ ಕಾರ್ಖಾನೆ ಆಪರೇಟರ್‌ಗಳಿಗೆ ಸಂರಚಿತ ಆನ್‌ಬೋರ್ಡಿಂಗ್. ಪ್ರತಿ ಹಂತವನ್ನು ನಿಮ್ಮ ಶಿಫ್ಟ್ ಮೇಲ್ವಿಚಾರಕರ ಸಹಿಯೊಂದಿಗೆ ಪೂರ್ಣಗೊಳಿಸಿ.',
      'ନୂତନ ଫ୍ୟାକ୍ଟୋରୀ ଅପରେଟର୍‌ମାନଙ୍କ ପାଇଁ ସଂରଚିତ ଅନବୋର୍ଡିଂ। ପ୍ରତ୍ୟେକ ପର୍ଯ୍ୟାୟ ଆପଣଙ୍କ ଶିଫ୍ଟ ସୁପରଭାଇଜର ସହି ସହିତ ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ।'
    ),
    day30: LA(
      [
        'Tour all production zones; locate emergency stops, fire extinguishers, and first-aid kits',
        'Read and sign this handbook; complete PPE sizing and issue log',
        'Shadow senior operator on one panel saw shift and one edge bander shift',
        'Learn Lamna Plus panel labeling codes and barcode scan at nesting station',
        'Complete lockout/tagout (LOTO) classroom module with maintenance lead',
        'Pass written safety quiz (80% minimum) covering PPE, zones, and incident reporting',
        'Perform supervised startup/shutdown on assigned primary machine once',
      ],
      [
        'सभी उत्पादन क्षेत्रों का दौरा; आपातकालीन स्टॉप, अग्निशामक और प्राथमिक चिकित्सा किट का स्थान जानें',
        'इस हैंडबुक को पढ़ें और हस्ताक्षर करें; PPE साइज़िंग और जारी लॉग पूरा करें',
        'एक पैनल saw शिफ्ट और एक edge bander शिफ्ट पर वरिष्ठ ऑपरेटर के साथ shadowing',
        'लमना प्लस पैनल लेबलिंग कोड और नेस्टिंग स्टेशन पर बारकोड स्कैन सीखें',
        'रखरखाव प्रमुख के साथ LOTO कक्षा मॉड्यूल पूरा करें',
        'PPE, क्षेत्र और घटना रिपोर्टिंग पर 80% न्यूनतम सुरक्षा प्रश्नोत्तरी उत्तीर्ण',
        'निर्दिष्ट प्राथमिक मशीन पर एक बार supervised startup/shutdown करें',
      ],
      [
        'ಎಲ್ಲಾ ಉತ್ಪಾದನಾ ವಲಯಗಳ ಪ್ರವಾಸ; ತುರ್ತು ಸ್ಟಾಪ್, ಅಗ್ನಿಶಾಮಕ ಮತ್ತು ಪ್ರಥಮ ಚಿಕಿತ್ಸಾ ಕಿಟ್‌ಗಳ ಸ್ಥಳ ತಿಳಿಯಿರಿ',
        'ಈ ಕೈಪಿಡಿಯನ್ನು ಓದಿ ಮತ್ತು ಸಹಿ ಮಾಡಿ; PPE ಅಳತೆ ಮತ್ತು ನೀಡಿಕೆ ಲಾಗ್ ಪೂರ್ಣಗೊಳಿಸಿ',
        'ಒಂದು ಪ್ಯಾನಲ್ saw ಶಿಫ್ಟ್ ಮತ್ತು ಒಂದು edge bander ಶಿಫ್ಟ್‌ನಲ್ಲಿ ಹಿರಿಯ ಆಪರೇಟರ್ ಜೊತೆ shadowing',
        'ಲಮ್ನಾ ಪ್ಲಸ್ ಪ್ಯಾನಲ್ ಲೇಬಲ್ ಕೋಡ್‌ಗಳು ಮತ್ತು ನೆಸ್ಟಿಂಗ್ ಸ್ಟೇಷನ್‌ನಲ್ಲಿ ಬಾರ್‌ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಕಲಿಯಿರಿ',
        'ನಿರ್ವಹಣಾ ಮುಖ್ಯಸ್ಥರೊಂದಿಗೆ LOTO ತರಗತಿ ಮಾಡ್ಯೂಲ್ ಪೂರ್ಣಗೊಳಿಸಿ',
        'PPE, ವಲಯಗಳು ಮತ್ತು ಘಟನೆ ವರದಿಯ ಮೇಲೆ 80% ಕನಿಷ್ಠ ಸುರಕ್ಷತಾ ಪ್ರಶ್ನೋತ್ತರಿ ಉತ್ತೀರ್ಣ',
        'ನಿಯೋಜಿತ ಪ್ರಾಥಮಿಕ ಯಂತ್ರದಲ್ಲಿ ಒಮ್ಮೆ ಮೇಲ್ವಿಚಾರಣೆಯ startup/shutdown ಮಾಡಿ',
      ],
      [
        'ସମସ୍ତ ଉତ୍ପାଦନ ଜୋନ ପରିଦର୍ଶନ; ଜରୁରୀକାଳୀନ ଷ୍ଟପ୍, ଅଗ୍ନିନିର୍ବାପକ ଏବଂ ପ୍ରଥମ ଚିକିତ୍ସା କିଟ୍‌ର ଅବସ୍ଥାନ ଜାଣନ୍ତୁ',
        'ଏହି ହ୍ୟାଣ୍ଡବୁକ୍ ପଢ଼ି ସହି କରନ୍ତୁ; PPE ମାପ ଏବଂ ପ୍ରଦାନ ଲଗ୍ ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ',
        'ଗୋଟିଏ ପ୍ୟାନେଲ saw ଶିଫ୍ଟ ଏବଂ ଗୋଟିଏ edge bander ଶିଫ୍ଟରେ ଜ୍ୟେଷ୍ଠ ଅପରେଟର ସହ ଶadowing',
        'ଲାମନା ପ୍ଲସ୍ ପ୍ୟାନେଲ୍ ଲେବଲ୍ କୋଡ୍ ଏବଂ ନେଷ୍ଟିଂ ଷ୍ଟେସନରେ ବାରକୋଡ୍ ସ୍କାନ୍ ଶିଖନ୍ତୁ',
        'ରକ୍ଷଣାବେକ୍ଷଣ ମୁଖ୍ୟ ସହ LOTO ଶ୍ରେଣୀକୋଠରୀ ମଡ୍ୟୁଲ୍ ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ',
        'PPE, ଜୋନ ଏବଂ ଘଟଣା ରିପୋର୍ଟିଂରେ 80% ସୁରକ୍ଷା ପ୍ରଶ୍ନ ଉତ୍ତୀର୍ଣ୍ଣ',
        'ନିର୍ଦ୍ଦିଷ୍ଟ ପ୍ରାଥମିକ ମେସିନରେ ଥରେ ତତ୍ତ୍ୱାବଧାନ startup/shutdown କରନ୍ତୁ',
      ]
    ),
    day60: LA(
      [
        'Run primary machine independently for full shift with quality audit sample',
        'Cross-train on secondary machine (boring or CNC load/unload)',
        'Complete nesting software basics: open cutlist, verify grain direction, flag mismatches',
        'Participate in one preventive maintenance session (oil, filter, belt check)',
        'Lead one 5S audit in assigned bay; photograph before/after',
        'Handle one rework job with supervisor debrief on root cause',
      ],
      [
        'गुणवत्ता ऑडिट नमूने के साथ पूरी शिफ्ट स्वतंत्र रूप से प्राथमिक मशीन चलाएँ',
        'द्वितीयक मशीन पर cross-train (boring या CNC load/unload)',
        'नेस्टिंग सॉफ्टवेयर मूल बातें: cutlist खोलें, grain direction सत्यापित करें',
        'एक preventive maintenance सत्र में भाग लें (तेल, फ़िल्टर, बेल्ट जांच)',
        'निर्दिष्ट bay में एक 5S ऑडिट का नेतृत्व करें; पहले/बाद की तस्वीरें',
        'सुपरवाइज़र debrief के साथ एक rework job संभालें',
      ],
      [
        'ಗುಣಮಟ್ಟ ಆಡಿಟ್ ಮಾದರಿಯೊಂದಿಗೆ ಪೂರ್ಣ ಶಿಫ್ಟ್ ಸ್ವತಂತ್ರವಾಗಿ ಪ್ರಾಥಮಿಕ ಯಂತ್ರ ನಡೆಸಿ',
        'ದ್ವಿತೀಯ ಯಂತ್ರದಲ್ಲಿ cross-train (boring ಅಥವಾ CNC load/unload)',
        'ನೆಸ್ಟಿಂಗ್ ಸಾಫ್ಟ್‌ವೇರ್ ಮೂಲಭೂತ: cutlist ತೆರೆಯಿರಿ, grain direction ಪರಿಶೀಲಿಸಿ',
        'ಒಂದು preventive maintenance ಅವಧಿಯಲ್ಲಿ ಭಾಗವಹಿಸಿ (ತೈಲ, ಫಿಲ್ಟರ್, ಬೆಲ್ಟ್)',
        'ನಿಯೋಜಿತ bay ನಲ್ಲಿ ಒಂದು 5S audit ನಡೆಸಿ; ಮೊದಲು/ನಂತರ ಛಾಯಾಚಿತ್ರ',
        'ಮೇಲ್ವಿಚಾರಕ debrief ಜೊತೆ ಒಂದು rework ಕೆಲಸ ನಿರ್ವಹಿಸಿ',
      ],
      [
        'ଗୁଣବତ୍ତା ଅଡିଟ୍ ନମୁନା ସହିତ ସମ୍ପୂର୍ଣ୍ଣ ଶିଫ୍ଟ ସ୍ୱତନ୍ତ୍ର ଭାବରେ ପ୍ରାଥମିକ ମେସିନ୍ ଚଳାନ୍ତୁ',
        'ଦ୍ୱିତୀୟ ମେସିନରେ cross-train (boring କିମ୍ବା CNC load/unload)',
        'ନେଷ୍ଟିଂ ସଫ୍ଟୱେର୍ ମୂଳଭୂତ: cutlist ଖୋଲନ୍ତୁ, grain direction ଯାଞ୍ଚ କରନ୍ତୁ',
        'ଗୋଟିଏ preventive maintenance ଅଧିବେଶନରେ ଭାଗ ନିଅନ୍ତୁ',
        'ନିର୍ଦ୍ଦିଷ୍ଟ bay ରେ ଗୋଟିଏ 5S audit ନେତୃତ୍ୱ କରନ୍ତୁ',
        'ସୁପରଭାଇଜର debrief ସହ ଗୋଟିଏ rework କାମ ସଂଭାଳନ୍ତୁ',
      ]
    ),
    day90: LA(
      [
        'Certified competent on primary machine; trainer sign-off in HR system',
        'Mentor next new hire for at least three shifts',
        'Submit one process improvement suggestion (safety, quality, or cycle time)',
        'Pass advanced troubleshooting practical on primary machine',
        'Eligible for L2 promotion review if attendance >95% and zero recordable incidents',
      ],
      [
        'प्राथमिक मशीन पर competent प्रमाणित; HR सिस्टम में trainer sign-off',
        'कम से कम तीन शिफ्टों के लिए अगले नए hire का mentorship',
        'एक process improvement सुझाव जमा करें (सुरक्षा, गुणवत्ता, या cycle time)',
        'प्राथमिक मशीन पर advanced troubleshooting practical उत्तीर्ण',
        '95% से अधिक attendance और zero recordable incidents पर L2 promotion review के लिए eligible',
      ],
      [
        'ಪ್ರಾಥಮಿಕ ಯಂತ್ರದಲ್ಲಿ competent ಪ್ರಮಾಣೀಕೃತ; HR ವ್ಯವಸ್ಥೆಯಲ್ಲಿ trainer sign-off',
        'ಕನಿಷ್ಠ ಮೂರು ಶಿಫ್ಟ್‌ಗಳಿಗೆ ಮುಂದಿನ ಹೊಸ hire ಗೆ mentorship',
        'ಒಂದು process improvement ಸಲಹೆ ಸಲ್ಲಿಸಿ (ಸುರಕ್ಷತೆ, ಗುಣಮಟ್ಟ, ಅಥವಾ cycle time)',
        'ಪ್ರಾಥಮಿಕ ಯಂತ್ರದಲ್ಲಿ advanced troubleshooting practical ಉತ್ತೀರ್ಣ',
        '95% ಕ್ಕಿಂತ ಹೆಚ್ಚು attendance ಮತ್ತು zero recordable incidents ನಲ್ಲಿ L2 promotion review ಗೆ eligible',
      ],
      [
        'ପ୍ରାଥମିକ ମେସିନରେ competent ପ୍ରମାଣିତ; HR ସିଷ୍ଟମରେ trainer sign-off',
        'ଅତିକମରେ ତିନି ଶିଫ୍ଟ ପାଇଁ ପରବର୍ତ୍ତୀ ନୂତନ hire କୁ mentorship',
        'ଗୋଟିଏ process improvement ପରାମର୍ଶ ଦାଖଲ କରନ୍ତୁ',
        'ପ୍ରାଥମିକ ମେସିନରେ advanced troubleshooting practical ଉତ୍ତୀର୍ଣ୍ଣ',
        '95% ଉପରେ attendance ଏବଂ zero recordable incidents ରେ L2 promotion review ପାଇଁ eligible',
      ]
    ),
  },

  'career-matrix': {
    intro: L(
      'Five-level operator ladder aligned to Lamna Plus competency assessments. Promotion requires skills sign-off, attendance, and safety record.',
      'लमना प्लस competency assessments से संरेखित पांच-स्तरीय ऑपरेटर सीढ़ी। पदोन्नति के लिए कौशल sign-off, attendance और safety record आवश्यक।',
      'ಲಮ್ನಾ ಪ್ಲಸ್ competency assessments ಗೆ ಸಂಯೋಜಿತ ಐದು-ಮಟ್ಟದ ಆಪರೇಟರ್ ಲ್ಯಾಡರ್. ಪದೋನ್ನತಿಗೆ ಕೌಶಲ್ಯ sign-off, ಹಾಜರಾತಿ ಮತ್ತು ಸುರಕ್ಷತಾ ದಾಖಲೆ ಅಗತ್ಯ.',
      'ଲାମନା ପ୍ଲସ୍ competency assessments ସହ ସଂଯୁକ୍ତ ପାଞ୍ଚ-ସ୍ତରୀୟ ଅପରେଟର୍ ସିଢ଼ି। ପଦୋନ୍ନତି ପାଇଁ ଦକ୍ଷତା sign-off, ଉପସ୍ଥିତି ଏବଂ ସୁରକ୍ଷା ରେକର୍ଡ ଆବଶ୍ୟକ।'
    ),
    levels: LA(
      [
        { level: 'L1', role: 'Trainee Operator', skills: 'Basic PPE, shadowing, handbook sign-off', promotion: '90-day onboarding complete; safety quiz pass' },
        { level: 'L2', role: 'Machine Operator', skills: 'Independent run on 1 primary machine; LOTO; daily inspection', promotion: '6 months L2; zero recordables; quality audit pass' },
        { level: 'L3', role: 'Senior Operator', skills: '2+ machines; mentor L1; troubleshooting; nesting basics', promotion: '12 months L3; lead 5S audit; improvement suggestion adopted' },
        { level: 'L4', role: 'Line Lead', skills: 'Shift bay coordination; scheduling; incident first response', promotion: 'Supervisor nomination; leadership assessment' },
        { level: 'L5', role: 'Production Supervisor', skills: 'KPI ownership; hiring; PM planning; customer escalation', promotion: 'Management review; factory manager approval' },
      ],
      [
        { level: 'L1', role: 'प्रशिक्षु ऑपरेटर', skills: 'मूल PPE, shadowing, handbook sign-off', promotion: '90-दिन onboarding पूर्ण; safety quiz pass' },
        { level: 'L2', role: 'मशीन ऑपरेटर', skills: '1 प्राथमिक मशीन स्वतंत्र run; LOTO; दैनिक निरीक्षण', promotion: '6 महीने L2; zero recordables; quality audit pass' },
        { level: 'L3', role: 'वरिष्ठ ऑपरेटर', skills: '2+ मशीनें; L1 mentorship; troubleshooting; nesting basics', promotion: '12 महीने L3; 5S audit lead; सुधार सुझाव अपनाया' },
        { level: 'L4', role: 'लाइन लीड', skills: 'शिफ्ट bay समन्वय; scheduling; incident first response', promotion: 'सुपरवाइज़र nomination; leadership assessment' },
        { level: 'L5', role: 'उत्पादन सुपरवाइज़र', skills: 'KPI ownership; hiring; PM planning; customer escalation', promotion: 'Management review; factory manager approval' },
      ],
      [
        { level: 'L1', role: 'ತರಬೇತಿ ಆಪರೇಟರ್', skills: 'ಮೂಲ PPE, shadowing, handbook sign-off', promotion: '90-ದಿನ onboarding ಪೂರ್ಣ; safety quiz pass' },
        { level: 'L2', role: 'ಯಂತ್ರ ಆಪರೇಟರ್', skills: '1 ಪ್ರಾಥಮಿಕ ಯಂತ್ರ ಸ್ವತಂತ್ರ run; LOTO; ದೈನಂದಿನ ಪರಿಶೀಲನೆ', promotion: '6 ತಿಂಗಳು L2; zero recordables; quality audit pass' },
        { level: 'L3', role: 'ಹಿರಿಯ ಆಪರೇಟರ್', skills: '2+ ಯಂತ್ರಗಳು; L1 mentorship; troubleshooting; nesting basics', promotion: '12 ತಿಂಗಳು L3; 5S audit lead; ಸುಧಾರಣೆ ಸಲಹೆ ಅಳವಡಿಕೆ' },
        { level: 'L4', role: 'ಲೈನ್ ಲೀಡ್', skills: 'ಶಿಫ್ಟ್ bay ಸಮನ್ವಯ; scheduling; incident first response', promotion: 'ಮೇಲ್ವಿಚಾರಕ nomination; leadership assessment' },
        { level: 'L5', role: 'ಉತ್ಪಾದನಾ ಮೇಲ್ವಿಚಾರಕ', skills: 'KPI ownership; hiring; PM planning; customer escalation', promotion: 'Management review; factory manager approval' },
      ],
      [
        { level: 'L1', role: 'ପ୍ରଶିକ୍ଷା ଅପରେଟର୍', skills: 'ମୂଳ PPE, shadowing, handbook sign-off', promotion: '90-ଦିନ onboarding ସମ୍ପୂର୍ଣ୍ଣ; safety quiz pass' },
        { level: 'L2', role: 'ମେସିନ୍ ଅପରେଟର୍', skills: '1 ପ୍ରାଥମିକ ମେସିନ୍ ସ୍ୱତନ୍ତ୍ର run; LOTO; ଦୈନିକ ନିରୀକ୍ଷଣ', promotion: '6 ମାସ L2; zero recordables; quality audit pass' },
        { level: 'L3', role: 'ଜ୍ୟେଷ୍ଠ ଅପରେଟର୍', skills: '2+ ମେସିନ୍; L1 mentorship; troubleshooting; nesting basics', promotion: '12 ମାସ L3; 5S audit lead; ସୁଧାର ପରାମର୍ଶ ଗ୍ରହଣ' },
        { level: 'L4', role: 'ଲାଇନ୍ ଲିଡ୍', skills: 'ଶିଫ୍ଟ bay ସମନ୍ୱୟ; scheduling; incident first response', promotion: 'ସୁପରଭାଇଜର nomination; leadership assessment' },
        { level: 'L5', role: 'ଉତ୍ପାଦନ ସୁପରଭାଇଜର', skills: 'KPI ownership; hiring; PM planning; customer escalation', promotion: 'Management review; factory manager approval' },
      ]
    ),
  },

  'factory-dos-donts': {
    dos: LA(
      [
        'Wear issued PPE at all times in production zones',
        'Report near-misses and hazards before end of shift',
        'Keep walkways clear; return tools to shadow boards',
        'Verify panel labels match cutlist before machining',
        'Lock out and tag before any guard removal or jam clearing',
        'Wash hands before hardware store and assembly food-adjacent jobs',
      ],
      [
        'उत्पादन क्षेत्रों में हर समय जारी PPE पहनें',
        'शिफ्ट समाप्ति से पहले near-misses और खतरों की रिपोर्ट करें',
        'रास्ते साफ रखें; उपकरण shadow boards पर लौटाएँ',
        'मशीनिंग से पहले पैनल लेबल cutlist से मेल खाते हैं verify करें',
        'guard हटाने या jam साफ करने से पहले lock out और tag करें',
        'hardware store और assembly में हाथ धोएँ',
      ],
      [
        'ಉತ್ಪಾದನಾ ವಲಯಗಳಲ್ಲಿ ಎಲ್ಲಾ ಸಮಯದಲ್ಲೂ ನೀಡಿದ PPE ಧರಿಸಿ',
        'ಶಿಫ್ಟ್ ಅಂತ್ಯಕ್ಕೂ ಮೊದಲು near-misses ಮತ್ತು ಅಪಾಯಗಳನ್ನು ವರದಿ ಮಾಡಿ',
        'ಮಾರ್ಗಗಳನ್ನು ಸ್ವಚ್ಛವಾಗಿ ಇರಿಸಿ; ಉಪಕರಣಗಳನ್ನು shadow boards ಗೆ ಹಿಂದಿರುಗಿಸಿ',
        'ಮೆಷಿನಿಂಗ್‌ಗೂ ಮೊದಲು ಪ್ಯಾನಲ್ ಲೇಬಲ್ cutlist ಜೊತೆ ಹೊಂದಾಣಿಕೆ ಪರಿಶೀಲಿಸಿ',
        'guard ತೆಗೆಯುವหรือ jam clearing ಮೊದಲು lock out ಮತ್ತು tag ಮಾಡಿ',
        'hardware store ಮತ್ತು assembly ನಲ್ಲಿ ಕೈಗಳನ್ನು ತೊಳೆಯಿರಿ',
      ],
      [
        'ଉତ୍ପାଦନ ଜୋନରେ ସର୍ବଦା ପ୍ରଦାନ PPE ପିନ୍ଦନ୍ତୁ',
        'ଶିଫ୍ଟ ଶେଷ ପୂର୍ବରୁ near-misses ଏବଂ ବିପଦ ଜଣାନ୍ତୁ',
        'ବାଟ ସଫା ରଖନ୍ତୁ; ଉପକରଣ shadow boards କୁ ଫେରାନ୍ତୁ',
        'ମେସିନିଂ ପୂର୍ବରୁ ପ୍ୟାନେଲ୍ ଲେବଲ୍ cutlist ସହ ମେଳ ଯାଞ୍ଚ କରନ୍ତୁ',
        'guard ଅପସାରଣ କିମ୍ବା jam clearing ପୂର୍ବରୁ lock out ଏବଂ tag କରନ୍ତୁ',
        'hardware store ଏବଂ assembly ରେ ହାତ ଧୋଇବେ',
      ]
    ),
    donts: LA(
      [
        'Never bypass interlocks, light curtains, or two-hand controls',
        'Do not run machines with missing or damaged guards',
        'No mobile phones in active machining zones',
        'Never stack panels above shoulder height without rack support',
        'Do not override pressure or speed limits without engineering approval',
        'No unauthorized visitors inside machine enclosures',
      ],
      [
        'interlocks, light curtains या two-hand controls bypass न करें',
        'guard missing या क्षतिग्रस्त होने पर मशीन न चलाएँ',
        'सक्रिय machining zones में mobile phone नहीं',
        'rack support के बिना shoulder height से ऊपर panels stack न करें',
        'engineering approval के बिना pressure या speed limits override न करें',
        'machine enclosures में अनधिकृत visitors नहीं',
      ],
      [
        'interlocks, light curtains ಅಥವಾ two-hand controls bypass ಮಾಡಬೇಡಿ',
        'guard ಕಾಣೆಯಾಗಿದ್ದರೆ ಅಥವಾ ಹಾನಿಯಾದರೆ ಯಂತ್ರ ನಡೆಸಬೇಡಿ',
        'ಸಕ್ರಿಯ machining zones ನಲ್ಲಿ mobile phone ಬೇಡ',
        'rack support ಇಲ್ಲದೆ shoulder height ಮೇಲೆ panels stack ಮಾಡಬೇಡಿ',
        'engineering approval ಇಲ್ಲದೆ pressure ಅಥವಾ speed limits override ಮಾಡಬೇಡಿ',
        'machine enclosures ನಲ್ಲಿ ಅನಧಿಕೃತ visitors ಬೇಡ',
      ],
      [
        'interlocks, light curtains କିମ୍ବା two-hand controls bypass କରନ୍ତୁ ନାହିଁ',
        'guard ନଥିବା କିମ୍ବା କ୍ଷତିଗ୍ରସ୍ତ ହେଲେ ମେସିନ୍ ଚଳାନ୍ତୁ ନାହିଁ',
        'ସକ୍ରିୟ machining zones ରେ mobile phone ନୁହେଁ',
        'rack support ବିନା shoulder height ଉପରେ panels stack କରନ୍ତୁ ନାହିଁ',
        'engineering approval ବିନା pressure କିମ୍ବା speed limits override କରନ୍ତୁ ନାହିଁ',
        'machine enclosures ଭିତରେ ଅନଧିକୃତ visitors ନୁହଁ',
      ]
    ),
  },

  'hardware-guide': {
    intro: L(
      'Standard hardware used in Lamna Plus modular kitchens and wardrobes. Verify SKU on pick list before issue from store.',
      'लमना प्लस modular kitchens और wardrobes में उपयोग किया जाने वाला standard hardware। store से issue से पहले pick list पर SKU verify करें।',
      'ಲಮ್ನಾ ಪ್ಲಸ್ modular kitchens ಮತ್ತು wardrobes ನಲ್ಲಿ ಬಳಸುವ standard hardware. store ನಿಂದ issue ಮೊದಲು pick list ನಲ್ಲಿ SKU verify ಮಾಡಿ.',
      'ଲାମନା ପ୍ଲସ୍ modular kitchens ଏବଂ wardrobes ରେ ବ୍ୟବହୃତ standard hardware। store ରୁ issue ପୂର୍ବରୁ pick list ରେ SKU verify କରନ୍ତୁ।'
    ),
    brands: LA(
      [
        {
          name: 'Hettich',
          description: 'Primary hinge and drawer slide supplier for base and wall units.',
          items: ['Sensys soft-close hinges 110°', 'InnoTech drawer runners 450mm', 'AvanTech you side panels', 'Align drilling templates'],
        },
        {
          name: 'Blum',
          description: 'Premium lift systems and wide drawer solutions.',
          items: ['Aventos HK top lift', 'Movento undermount slides', 'TIP-ON push latch', 'SERVO-DRIVE electric assist'],
        },
        {
          name: 'Ebco',
          description: 'Cost-effective hardware for carcass assembly and wardrobe internals.',
          items: ['SS hinges 0mm crank', 'Telescopic slides 300mm', 'Wardrobe hanging rods', 'Shelf supports 5mm pin'],
        },
      ],
      [
        {
          name: 'Hettich',
          description: 'base और wall units के लिए प्राथमिक hinge और drawer slide supplier।',
          items: ['Sensys soft-close hinges 110°', 'InnoTech drawer runners 450mm', 'AvanTech you side panels', 'Align drilling templates'],
        },
        {
          name: 'Blum',
          description: 'premium lift systems और wide drawer solutions।',
          items: ['Aventos HK top lift', 'Movento undermount slides', 'TIP-ON push latch', 'SERVO-DRIVE electric assist'],
        },
        {
          name: 'Ebco',
          description: 'carcass assembly और wardrobe internals के लिए cost-effective hardware।',
          items: ['SS hinges 0mm crank', 'Telescopic slides 300mm', 'Wardrobe hanging rods', 'Shelf supports 5mm pin'],
        },
      ],
      [
        {
          name: 'Hettich',
          description: 'base ಮತ್ತು wall units ಗೆ ಪ್ರಾಥಮಿಕ hinge ಮತ್ತು drawer slide supplier.',
          items: ['Sensys soft-close hinges 110°', 'InnoTech drawer runners 450mm', 'AvanTech you side panels', 'Align drilling templates'],
        },
        {
          name: 'Blum',
          description: 'premium lift systems ಮತ್ತು wide drawer solutions.',
          items: ['Aventos HK top lift', 'Movento undermount slides', 'TIP-ON push latch', 'SERVO-DRIVE electric assist'],
        },
        {
          name: 'Ebco',
          description: 'carcass assembly ಮತ್ತು wardrobe internals ಗೆ cost-effective hardware.',
          items: ['SS hinges 0mm crank', 'Telescopic slides 300mm', 'Wardrobe hanging rods', 'Shelf supports 5mm pin'],
        },
      ],
      [
        {
          name: 'Hettich',
          description: 'base ଏବଂ wall units ପାଇଁ ପ୍ରାଥମିକ hinge ଏବଂ drawer slide supplier।',
          items: ['Sensys soft-close hinges 110°', 'InnoTech drawer runners 450mm', 'AvanTech you side panels', 'Align drilling templates'],
        },
        {
          name: 'Blum',
          description: 'premium lift systems ଏବଂ wide drawer solutions।',
          items: ['Aventos HK top lift', 'Movento undermount slides', 'TIP-ON push latch', 'SERVO-DRIVE electric assist'],
        },
        {
          name: 'Ebco',
          description: 'carcass assembly ଏବଂ wardrobe internals ପାଇଁ cost-effective hardware।',
          items: ['SS hinges 0mm crank', 'Telescopic slides 300mm', 'Wardrobe hanging rods', 'Shelf supports 5mm pin'],
        },
      ]
    ),
  },

  'nesting-labeling': {
    steps: LA(
      [
        'Import approved cutlist CSV into nesting software; verify project ID and revision',
        'Confirm grain direction symbols match laminate face codes on pick list',
        'Assign remnant priority for offcuts above minimum usable size (300×300 mm)',
        'Print QR labels; affix to panel face before leaving saw station',
        'Scan label at each downstream machine to log traceability',
        'Bundle nested sheets by job phase (carcass, shutter, filler) with color tags',
        'Record sheet yield % and flag waste above 12% to supervisor',
        'Store labeled offcuts in remnant rack with date and material code',
      ],
      [
        'अनुमोदित cutlist CSV nesting software में import करें; project ID और revision verify करें',
        'grain direction symbols pick list पर laminate face codes से match confirm करें',
        '300×300 mm से ऊपर usable size offcuts के लिए remnant priority assign करें',
        'QR labels print करें; saw station छोड़ने से पहले panel face पर लगाएँ',
        'traceability log के लिए प्रत्येक downstream machine पर label scan करें',
        'job phase (carcass, shutter, filler) के अनुसार color tags के साथ bundle करें',
        'sheet yield % record करें; 12% से अधिक waste supervisor को flag करें',
        'date और material code के साथ remnant rack में labeled offcuts store करें',
      ],
      [
        'ಅನುಮೋದಿತ cutlist CSV nesting software ಗೆ import ಮಾಡಿ; project ID ಮತ್ತು revision verify ಮಾಡಿ',
        'grain direction symbols pick list ನ laminate face codes ಜೊತೆ match confirm ಮಾಡಿ',
        '300×300 mm ಮೇಲೆ usable size offcuts ಗೆ remnant priority assign ಮಾಡಿ',
        'QR labels print ಮಾಡಿ; saw station ಬಿಡುವ ಮೊದಲು panel face ಗೆ affix ಮಾಡಿ',
        'traceability log ಗೆ ಪ್ರತಿ downstream machine ನಲ್ಲಿ label scan ಮಾಡಿ',
        'job phase (carcass, shutter, filler) ಪ್ರಕಾರ color tags ಜೊತೆ bundle ಮಾಡಿ',
        'sheet yield % record ಮಾಡಿ; 12% ಮೇಲೆ waste supervisor ಗೆ flag ಮಾಡಿ',
        'date ಮತ್ತು material code ಜೊತೆ remnant rack ನಲ್ಲಿ labeled offcuts store ಮಾಡಿ',
      ],
      [
        'ଅନୁମୋଦିତ cutlist CSV nesting software ରେ import କରନ୍ତୁ; project ID ଏବଂ revision verify କରନ୍ତୁ',
        'grain direction symbols pick list ର laminate face codes ସହ match confirm କରନ୍ତୁ',
        '300×300 mm ଉପରେ usable size offcuts ପାଇଁ remnant priority assign କରନ୍ତୁ',
        'QR labels print କରନ୍ତୁ; saw station ଛାଡିବା ପୂର୍ବରୁ panel face ରେ affix କରନ୍ତୁ',
        'traceability log ପାଇଁ ପ୍ରତ୍ୟେକ downstream machine ରେ label scan କରନ୍ତୁ',
        'job phase (carcass, shutter, filler) ଅନୁଯାୟୀ color tags ସହ bundle କରନ୍ତୁ',
        'sheet yield % record କରନ୍ତୁ; 12% ଉପରେ waste supervisor କୁ flag କରନ୍ତୁ',
        'date ଏବଂ material code ସହ remnant rack ରେ labeled offcuts store କରନ୍ତୁ',
      ]
    ),
    note: L(
      'Mismatched labels are a stop-work event. Do not machine unlabeled panels.',
      'गलत labels stop-work event हैं। unlabeled panels machine न करें।',
      'ತಪ್ಪಾದ labels stop-work event. unlabeled panels machine ಮಾಡಬೇಡಿ.',
      'ଭୁଲ labels stop-work event। unlabeled panels machine କରନ୍ତୁ ନାହିଁ।'
    ),
  },

  forms: {
    safetyIncident: {
      title: L('Safety Incident Report', 'सुरक्षा घटना रिपोर्ट', 'ಸುರಕ್ಷತಾ ಘಟನೆ ವರದಿ', 'ସୁରକ୍ଷା ଘଟଣା ରିପୋର୍ଟ'),
      description: L(
        'Complete within 1 hour of any injury, near-miss, or property damage.',
        'किसी भी injury, near-miss, या property damage के 1 घंटे के भीतर पूरा करें।',
        'ಯಾವುದೇ injury, near-miss, ಅಥವಾ property damage ನ 1 ಗಂಟೆಯ ಒಳಗೆ ಪೂರ್ಣಗೊಳಿಸಿ.',
        'ଯେକୌଣସି injury, near-miss, କିମ୍ବା property damage ର 1 ଘଣ୍ଟା ଭିତରେ ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ।'
      ),
      fields: LA(
        ['Date / time', 'Location / machine', 'Person(s) involved', 'Injury type', 'Witness names', 'Immediate action taken', 'Root cause (initial)', 'Corrective action plan'],
        ['दिनांक / समय', 'स्थान / मशीन', 'संबंधित व्यक्ति', 'चोट का प्रकार', 'गवाहों के नाम', 'तत्काल कार्रवाई', 'मूल कारण (प्रारंभिक)', 'सुधारात्मक योजना'],
        ['ದಿನಾಂಕ / ಸಮಯ', 'ಸ್ಥಳ / ಯಂತ್ರ', 'ಸಂಬಂಧಿತ ವ್ಯಕ್ತಿಗಳು', 'ಗಾಯದ ಪ್ರಕಾರ', 'ಸākṣi ಹೆಸರುಗಳು', 'ತಕ್ಷಣ ಕ್ರಮ', 'ಮೂಲ ಕಾರಣ (ಆರಂಭಿಕ)', 'ಸರಿಪಡಿಸುವ ಯೋಜನೆ'],
        ['ତାରିଖ / ସମୟ', 'ଅବସ୍ଥାନ / ମେସିନ୍', 'ଜଡିତ ବ୍ୟକ୍ତି', 'ଆଘାତ ପ୍ରକାର', 'ସାକ୍ଷୀ ନାମ', 'ତତକ୍ଷଣାତ୍ କାର୍ଯ୍ୟ', 'ମୂଳ କାରଣ (ଆରମ୍ଭିକ)', 'ସଂଶୋଧନ ଯୋଜନା']
      ),
    },
    attendancePolicy: {
      title: L('Attendance & Conduct Policy Acknowledgment', 'उपस्थिति और आचरण नीति स्वीकृति', 'ಹಾಜರಾತಿ ಮತ್ತು ನಡವಳಿಕೆ ನೀತಿ ಅಂಗೀಕಾರ', 'ଉପସ୍ଥିତି ଏବଂ ଆଚରଣ ନୀତି ସ୍ୱୀକୃତି'),
      description: L(
        'Sign to confirm understanding of shift times, leave rules, and conduct expectations.',
        'शिफ्ट समय, leave rules, और conduct expectations की समझ की पुष्टि के लिए हस्ताक्षर करें।',
        'shift times, leave rules, ಮತ್ತು conduct expectations ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದನ್ನು ದೃಢೀಕರಿಸಲು ಸಹಿ ಮಾಡಿ.',
        'shift times, leave rules, ଏବଂ conduct expectations ବୁଝିବା ନିଶ୍ଚିତ କରିବାକୁ ସହି କରନ୍ତୁ।'
      ),
      fields: LA(
        ['Employee ID', 'Department', 'Shift pattern', 'Late arrival policy', 'Leave request process', 'Mobile phone policy', 'Substance policy', 'Acknowledgment date'],
        ['कर्मचारी ID', 'विभाग', 'शिफ्ट पैटर्न', 'देर से आने की नीति', 'leave request process', 'mobile phone policy', 'substance policy', 'स्वीकृति दिनांक'],
        ['ಉದ್ಯೋಗಿ ID', 'ವಿಭಾಗ', 'shift pattern', 'ತಡವಾಗಿ ಬರುವ ನೀತಿ', 'leave request process', 'mobile phone policy', 'substance policy', 'ಅಂಗೀಕಾರ ದಿನಾಂಕ'],
        ['କର୍ମଚାରୀ ID', 'ବିଭାଗ', 'shift pattern', 'ବିଳମ୍ବ ଆସିବା ନୀତି', 'leave request process', 'mobile phone policy', 'substance policy', 'ସ୍ୱୀକୃତି ତାରିଖ']
      ),
    },
    dailyProduction: {
      title: L('Daily Production Log', 'दैनिक उत्पादन लॉग', 'ದೈನಂದಿನ ಉತ್ಪಾದನಾ ಲಾಗ್', 'ଦୈନିକ ଉତ୍ପାଦନ ଲଗ୍'),
      description: L(
        'Shift-end record of output, downtime, and material exceptions.',
        'output, downtime, और material exceptions का shift-end record।',
        'output, downtime, ಮತ್ತು material exceptions ನ shift-end record.',
        'output, downtime, ଏବଂ material exceptions ର shift-end record।'
      ),
      fields: LA(
        ['Job / project ID', 'Panels cut', 'Edge meters run', 'Bore count', 'Downtime minutes', 'Downtime reason', 'Scrap count', 'Supervisor review'],
        ['job / project ID', 'panels cut', 'edge meters run', 'bore count', 'downtime minutes', 'downtime reason', 'scrap count', 'supervisor review'],
        ['job / project ID', 'panels cut', 'edge meters run', 'bore count', 'downtime minutes', 'downtime reason', 'scrap count', 'supervisor review'],
        ['job / project ID', 'panels cut', 'edge meters run', 'bore count', 'downtime minutes', 'downtime reason', 'scrap count', 'supervisor review']
      ),
      checklist: LA(
        ['All machines shut down per SOP', 'Waste bins emptied', 'Labels reconciled with cutlist', 'Open maintenance tickets updated'],
        ['सभी मशीनें SOP के अनुसार shut down', 'waste bins emptied', 'labels cutlist से reconciled', 'open maintenance tickets updated'],
        ['ಎಲ್ಲಾ ಯಂತ್ರಗಳು SOP ಪ್ರಕಾರ shut down', 'waste bins emptied', 'labels cutlist ಜೊತೆ reconciled', 'open maintenance tickets updated'],
        ['ସମସ୍ତ ମେସିନ୍ SOP ଅନୁଯାୟୀ shut down', 'waste bins emptied', 'labels cutlist ସହ reconciled', 'open maintenance tickets updated']
      ),
    },
    qualityInspection: {
      title: L('In-Process Quality Inspection', 'प्रक्रिया में गुणवत्ता निरीक्षण', 'ಪ್ರಕ್ರಿಯೆಯಲ್ಲಿನ ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ', 'ପ୍ରକ୍ରିୟା ମଧ୍ୟସ୍ଥ ଗୁଣବତ୍ତା ନିରୀକ୍ଷଣ'),
      description: L(
        'Sample inspection at defined control points per job phase.',
        'job phase के अनुसार defined control points पर sample inspection।',
        'job phase ಪ್ರಕಾರ defined control points ನಲ್ಲಿ sample inspection.',
        'job phase ଅନୁଯାୟୀ defined control points ରେ sample inspection।'
      ),
      fields: LA(
        ['Sample ID', 'Dimension check', 'Edge quality', 'Bore alignment', 'Surface defect', 'Pass / fail', 'Rework ticket #', 'Inspector sign-off'],
        ['sample ID', 'dimension check', 'edge quality', 'bore alignment', 'surface defect', 'pass / fail', 'rework ticket #', 'inspector sign-off'],
        ['sample ID', 'dimension check', 'edge quality', 'bore alignment', 'surface defect', 'pass / fail', 'rework ticket #', 'inspector sign-off'],
        ['sample ID', 'dimension check', 'edge quality', 'bore alignment', 'surface defect', 'pass / fail', 'rework ticket #', 'inspector sign-off']
      ),
      checklist: LA(
        ['Calipers calibrated this week', 'Sample from first-off and mid-batch', 'Photo attached for fail items', 'NCR raised if repeat defect'],
        ['calipers this week calibrated', 'first-off और mid-batch से sample', 'fail items के लिए photo attached', 'repeat defect पर NCR raised'],
        ['calipers this week calibrated', 'first-off ಮತ್ತು mid-batch ನಿಂದ sample', 'fail items ಗೆ photo attached', 'repeat defect ನಲ್ಲಿ NCR raised'],
        ['calipers this week calibrated', 'first-off ଏବଂ mid-batch ରୁ sample', 'fail items ପାଇଁ photo attached', 'repeat defect ରେ NCR raised']
      ),
    },
    preventiveMaintenance: {
      title: L('Preventive Maintenance Checklist', 'निवारक रखरखाव चेकलिस्ट', 'ತಡೆಗಟ್ಟುವ ನಿರ್ವಹಣಾ ಪರಿಶೀಲನಾಪಟ್ಟಿ', 'ପ୍ରତିରୋଧକ ରକ୍ଷଣାବେକ୍ଷଣ ଚେକଲିଷ୍ଟ'),
      description: L(
        'Weekly/monthly PM tasks per machine asset tag.',
        'machine asset tag के अनुसार weekly/monthly PM tasks।',
        'machine asset tag ಪ್ರಕಾರ weekly/monthly PM tasks.',
        'machine asset tag ଅନୁଯାୟୀ weekly/monthly PM tasks।'
      ),
      fields: LA(
        ['Asset tag', 'PM interval', 'Technician name', 'Lubrication points', 'Filter condition', 'Belt tension', 'Electrical connections', 'Next due date'],
        ['asset tag', 'PM interval', 'technician name', 'lubrication points', 'filter condition', 'belt tension', 'electrical connections', 'next due date'],
        ['asset tag', 'PM interval', 'technician name', 'lubrication points', 'filter condition', 'belt tension', 'electrical connections', 'next due date'],
        ['asset tag', 'PM interval', 'technician name', 'lubrication points', 'filter condition', 'belt tension', 'electrical connections', 'next due date']
      ),
      checklist: LA(
        ['Machine locked out before PM', ' OEM spec lubricants only', 'Wear parts inventory checked', 'Test run documented before release'],
        ['PM से पहले machine locked out', 'OEM spec lubricants only', 'wear parts inventory checked', 'release से पहले test run documented'],
        ['PM ಮೊದಲು machine locked out', 'OEM spec lubricants only', 'wear parts inventory checked', 'release ಮೊದಲು test run documented'],
        ['PM ପୂର୍ବରୁ machine locked out', 'OEM spec lubricants only', 'wear parts inventory checked', 'release ପୂର୍ବରୁ test run documented']
      ),
    },
    machineAuthorization: {
      title: L('Machine Operation Authorization', 'मशीन संचालन प्राधिकरण', 'ಯಂತ್ರ ಕಾರ್ಯಾಚರಣೆ ಅಧಿಕಾರ', 'ମେସିନ୍ କାର୍ଯ୍ୟଚାଳନା ଅନୁମୋଦନ'),
      description: L(
        'Trainer and supervisor sign-off before independent operation.',
        'स्वतंत्र operation से पहले trainer और supervisor sign-off।',
        'ಸ್ವತಂತ್ರ operation ಮೊದಲು trainer ಮತ್ತು supervisor sign-off.',
        'ସ୍ୱତନ୍ତ୍ର operation ପୂର୍ବରୁ trainer ଏବଂ supervisor sign-off।'
      ),
      fields: LA(
        ['Operator name', 'Machine ID', 'Training hours', 'Trainer name', 'Practical test date', 'Limitations / notes', 'Authorization expiry', 'Supervisor approval'],
        ['operator name', 'machine ID', 'training hours', 'trainer name', 'practical test date', 'limitations / notes', 'authorization expiry', 'supervisor approval'],
        ['operator name', 'machine ID', 'training hours', 'trainer name', 'practical test date', 'limitations / notes', 'authorization expiry', 'supervisor approval'],
        ['operator name', 'machine ID', 'training hours', 'trainer name', 'practical test date', 'limitations / notes', 'authorization expiry', 'supervisor approval']
      ),
      checklist: LA(
        ['Startup/shutdown demonstrated', 'Emergency stop tested', 'LOTO procedure verified', 'Handbook section reviewed'],
        ['startup/shutdown demonstrated', 'emergency stop tested', 'LOTO procedure verified', 'handbook section reviewed'],
        ['startup/shutdown demonstrated', 'emergency stop tested', 'LOTO procedure verified', 'handbook section reviewed'],
        ['startup/shutdown demonstrated', 'emergency stop tested', 'LOTO procedure verified', 'handbook section reviewed']
      ),
    },
  },
};


const MACHINES = [
  {
    "id": "cold-press",
    "title": {
      "en": "100T 4-Cylinder Cold Press",
      "hi": "100T 4-सिलेंडर कोल्ड प्रेस",
      "kn": "100T 4-ಸಿಲಿಂಡರ್ ಕೋಲ್ಡ್ ಪ್ರೆಸ್",
      "or": "100T 4-ସିଲିଣ୍ଡର୍ କୋଲ୍ଡ୍ ପ୍ରେସ୍"
    },
    "photos": [
      {
        "path": "assets/machines/cold-press-front.svg",
        "caption": {
          "en": "Front view — platens and light curtain",
          "hi": "सामने — platens और light curtain",
          "kn": "ಮುಂಭಾಗ — platens ಮತ್ತು light curtain",
          "or": "ସାମ୍ନା — platens ଏବଂ light curtain"
        },
        "callouts": [
          {
            "x": 22,
            "y": 35,
            "label": {
              "en": "Fixed platen",
              "hi": "स्थिर platen",
              "kn": "ಸ್ಥಿರ platen",
              "or": "ସ୍ଥିର platen"
            }
          },
          {
            "x": 68,
            "y": 42,
            "label": {
              "en": "Moving platen",
              "hi": "चल platen",
              "kn": "ಚಲ platen",
              "or": "ଚଳ platen"
            }
          },
          {
            "x": 50,
            "y": 78,
            "label": {
              "en": "Control pedestal",
              "hi": "नियंत्रण pedestal",
              "kn": "ನಿಯಂತ್ರಣ pedestal",
              "or": "ନିୟନ୍ତ୍ରଣ pedestal"
            }
          }
        ]
      },
      {
        "path": "assets/machines/cold-press-control.svg",
        "caption": {
          "en": "Control panel — pressure and timer",
          "hi": "नियंत्रण — pressure और timer",
          "kn": "ನಿಯಂತ್ರಣ — pressure ಮತ್ತು timer",
          "or": "ନିୟନ୍ତ୍ରଣ — pressure ଏବଂ timer"
        },
        "callouts": [
          {
            "x": 40,
            "y": 30,
            "label": {
              "en": "Pressure gauge",
              "hi": "दबाव gauge",
              "kn": "ಒತ್ತಡ gauge",
              "or": "ଚାପ gauge"
            }
          },
          {
            "x": 62,
            "y": 55,
            "label": {
              "en": "Cycle start",
              "hi": "चक्र start",
              "kn": "ಚಕ್ರ start",
              "or": "ଚକ୍ର start"
            }
          }
        ]
      }
    ],
    "specs": {
      "Rated force": {
        "en": "100 metric tons (4 cylinders)",
        "hi": "100 मीट्रिक टन (4 सिलेंडर)",
        "kn": "100 metric tons (4 cylinders)",
        "or": "100 metric tons (4 cylinders)"
      },
      "Platen size": "2500 × 1300 mm",
      "Max daylight": "150 mm",
      "Hydraulic oil": "ISO VG 46",
      "Typical cycle": "45–90 s @ 12–18 bar"
    },
    "sections": {
      "purpose": {
        "en": "Bond pre-glued laminate panels under controlled pressure for carcass and shutter assemblies.",
        "hi": "pre-glued laminate panels को नियंत्रित दबाव में carcass/shutter assemblies के लिए bond करें।",
        "kn": "pre-glued laminate panels ನಿಯಂತ್ರಿತ ಒತ್ತಡದಲ್ಲಿ carcass/shutter bond.",
        "or": "pre-glued laminate panels ନିୟନ୍ତ୍ରିତ ଚାପରେ carcass/shutter bond."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hearing protection",
          "No loose clothing/jewelry"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "श्रवण सुरक्षा",
          "ढीले कपड़े/गहने नहीं"
        ],
        "kn": [
          "ಸುರಕ್ಷತಾ shoes",
          "ಸುರಕ್ಷತಾ glasses",
          "ಶ್ರವಣ ಸುರಕ್ಷತೆ",
          "ಸಡಿಗಾದ ಬಟ್ಟೆ/ಆಭರಣ ಬೇಡ"
        ],
        "or": [
          "ସୁରକ୍ଷା shoes",
          "ସୁରକ୍ଷା glasses",
          "ଶ୍ରବଣ ସୁରକ୍ଷା",
          "ଢିଲା ପୋଷାକ/ଗହଣା ନୁହେଁ"
        ]
      },
      "safetyZones": {
        "en": [
          "Hands never between platens during cycle",
          "3 m front clearance when press closed",
          "Only L3+ adjust pressure setpoints"
        ],
        "hi": [
          "cycle में platens के बीच हाथ नहीं",
          "press closed होने पर 3 m clearance",
          "केवल L3+ pressure setpoints adjust"
        ],
        "kn": [
          "cycle ನಲ್ಲಿ platens ನಡುವೆ ಕೈ ಬೇಡ",
          "press closed 3 m clearance",
          "L3+ ಮಾತ್ರ pressure adjust"
        ],
        "or": [
          "cycle ସମୟରେ platens ମଧ୍ୟରେ ହାତ ନୁହେଁ",
          "press closed 3 m clearance",
          "L3+ ମାତ୍ର pressure adjust"
        ]
      },
      "startupChecklist": {
        "en": [
          "Verify E-stop and light curtain test OK",
          "Check hydraulic oil sight glass",
          "Confirm release film on lower platen",
          "Inspect platens for glue buildup",
          "Clear bed of foreign objects",
          "Log pressure setpoint on shift sheet"
        ],
        "hi": [
          "E-stop/light curtain test OK",
          "hydraulic oil sight glass check",
          "lower platen release film confirm",
          "platens glue buildup inspect",
          "bed foreign objects clear",
          "shift sheet pressure log"
        ],
        "kn": [
          "E-stop/light curtain test OK",
          "hydraulic oil check",
          "release film confirm",
          "platens inspect",
          "bed clear",
          "shift sheet log"
        ],
        "or": [
          "E-stop/light curtain test OK",
          "hydraulic oil check",
          "release film confirm",
          "platens inspect",
          "bed clear",
          "shift sheet log"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Complete in-cycle work; wait full dwell",
          "Return pressure to zero; verify gauge",
          "Lock control panel; tag wet glue stacks",
          "Wipe platens with approved cleaner if needed",
          "Record cycle count on traveler"
        ],
        "hi": [
          "in-cycle complete; full dwell",
          "pressure zero verify",
          "panel lock; wet glue tag",
          "approved cleaner wipe",
          "traveler cycle count"
        ],
        "kn": [
          "in-cycle complete; full dwell",
          "pressure zero",
          "panel lock; wet glue tag",
          "cleaner wipe",
          "cycle count record"
        ],
        "or": [
          "in-cycle complete; full dwell",
          "pressure zero",
          "panel lock; wet glue tag",
          "cleaner wipe",
          "cycle count record"
        ]
      },
      "dailyInspection": {
        "en": [
          "Check cylinder seals for weeping",
          "Listen for abnormal pump noise",
          "Verify stack label matches traveler",
          "Confirm stack height within post mark"
        ],
        "hi": [
          "cylinder seals weeping check",
          "pump noise listen",
          "stack label traveler match",
          "stack height post mark"
        ],
        "kn": [
          "cylinder seals check",
          "pump noise listen",
          "label traveler match",
          "stack height check"
        ],
        "or": [
          "cylinder seals check",
          "pump noise listen",
          "label traveler match",
          "stack height check"
        ]
      },
      "operationSteps": {
        "en": [
          "Scan panel QR; verify glue spec on traveler",
          "Build stack longest panel bottom; align edges",
          "Set pressure per laminate TDS (12–18 bar typical)",
          "Set dwell per adhesive datasheet",
          "Confirm light curtain clear; close gate",
          "Press start; stand outside curtain zone",
          "Verify zero pressure before opening gate",
          "Move stack to drying rack ≥30 minutes"
        ],
        "hi": [
          "panel QR scan; traveler glue spec verify",
          "longest bottom; edges align",
          "laminate TDS pressure set",
          "adhesive datasheet dwell set",
          "curtain clear; gate close",
          "start; curtain zone बाहर",
          "zero pressure verify; gate open",
          "drying rack ≥30 min"
        ],
        "kn": [
          "panel QR scan; traveler verify",
          "longest bottom; align",
          "TDS pressure set",
          "dwell set",
          "curtain clear; gate close",
          "start; curtain ಹೊರ",
          "zero pressure verify",
          "drying rack ≥30 min"
        ],
        "or": [
          "panel QR scan; traveler verify",
          "longest bottom; align",
          "TDS pressure set",
          "dwell set",
          "curtain clear; gate close",
          "start; curtain ବାହାର",
          "zero pressure verify",
          "drying rack ≥30 min"
        ]
      },
      "commonMistakes": {
        "en": [
          "Reach between platens during cycle",
          "Exceed max stack height",
          "Skip release film replacement",
          "Override light curtain fault"
        ],
        "hi": [
          "cycle में platens के बीच हाथ",
          "max stack height exceed",
          "release film skip",
          "curtain fault override"
        ],
        "kn": [
          "cycle platens ನಡುವೆ ಕೈ",
          "max height exceed",
          "release film skip",
          "curtain override"
        ],
        "or": [
          "cycle platens ମଧ୍ୟରେ ହାତ",
          "max height exceed",
          "release film skip",
          "curtain override"
        ]
      },
      "correctPractice": {
        "en": [
          "Wait zero pressure before opening",
          "Center load within stack limits",
          "Replace release film each shift",
          "Report curtain faults immediately"
        ],
        "hi": [
          "zero pressure wait",
          "center load",
          "shift start release film",
          "curtain faults report"
        ],
        "kn": [
          "zero pressure wait",
          "center load",
          "release film replace",
          "curtain faults report"
        ],
        "or": [
          "zero pressure wait",
          "center load",
          "release film replace",
          "curtain faults report"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "No edge blow-out on 24 h cure sample",
          "Flatness within 1.5 mm/m",
          "Glue line invisible at 500 mm",
          "Traveler signed pressure/dwell"
        ],
        "hi": [
          "24 h cure sample no blow-out",
          "flatness 1.5 mm/m",
          "glue line invisible 500 mm",
          "traveler signed"
        ],
        "kn": [
          "24 h sample no blow-out",
          "flatness 1.5 mm/m",
          "glue line invisible",
          "traveler signed"
        ],
        "or": [
          "24 h sample no blow-out",
          "flatness 1.5 mm/m",
          "glue line invisible",
          "traveler signed"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "Uneven thickness after cycle",
            "cause": "Worn platens or debris",
            "action": "Clean platens; check parallelism; call maintenance"
          },
          {
            "symptom": "Low pressure reading",
            "cause": "Hydraulic leak or low oil",
            "action": "Check sight glass; inspect hoses; reduce load"
          },
          {
            "symptom": "Panel sticks to platen",
            "cause": "Old release film",
            "action": "Replace film; adjust glue spread"
          },
          {
            "symptom": "Timer will not hold",
            "cause": "Faulty relay/PLC",
            "action": "Tag out; maintenance verify circuit"
          },
          {
            "symptom": "Cylinder drift in dwell",
            "cause": "Seal wear",
            "action": "Reduce pressure 10%; schedule seal kit"
          },
          {
            "symptom": "E-stop will not reset",
            "cause": "Circuit open/latched",
            "action": "Twist-reset all E-stops; verify interlocks"
          }
        ],
        "hi": [
          {
            "symptom": "चक्र के बाद असमान मोटाई",
            "cause": "घिसे platens/मलबा",
            "action": "platens साफ; parallelism check; maintenance"
          },
          {
            "symptom": "कम pressure reading",
            "cause": "hydraulic leak/कम तेल",
            "action": "sight glass; hoses inspect; load कम"
          },
          {
            "symptom": "panel platen से चिपकता",
            "cause": "पुरानी release film",
            "action": "film replace; glue spread adjust"
          },
          {
            "symptom": "timer hold नहीं",
            "cause": "faulty relay/PLC",
            "action": "tag out; maintenance"
          },
          {
            "symptom": "dwell में cylinder drift",
            "cause": "seal wear",
            "action": "pressure 10% कम; seal kit"
          },
          {
            "symptom": "E-stop reset नहीं",
            "cause": "circuit open/latched",
            "action": "E-stops reset; interlocks verify"
          }
        ],
        "kn": [
          {
            "symptom": "ಚಕ್ರದ ನಂತರ ಅಸಮಾನ thickness",
            "cause": "ಅರಿತ platens/ಅವಶೇಷ",
            "action": "platens clean; parallelism; maintenance"
          },
          {
            "symptom": "low pressure",
            "cause": "hydraulic leak/low oil",
            "action": "sight glass; hoses; reduce load"
          },
          {
            "symptom": "panel sticks",
            "cause": "old release film",
            "action": "film replace; glue adjust"
          },
          {
            "symptom": "timer no hold",
            "cause": "faulty relay/PLC",
            "action": "tag out; maintenance"
          },
          {
            "symptom": "cylinder drift",
            "cause": "seal wear",
            "action": "pressure reduce; seal kit"
          },
          {
            "symptom": "E-stop no reset",
            "cause": "circuit open",
            "action": "E-stops reset; interlocks"
          }
        ],
        "or": [
          {
            "symptom": "ଚକ୍ର ପରେ ଅସମାନ thickness",
            "cause": "କ୍ଷୟ platens/ମଲବା",
            "action": "platens clean; parallelism; maintenance"
          },
          {
            "symptom": "low pressure",
            "cause": "hydraulic leak/low oil",
            "action": "sight glass; hoses; reduce load"
          },
          {
            "symptom": "panel sticks",
            "cause": "old release film",
            "action": "film replace; glue adjust"
          },
          {
            "symptom": "timer no hold",
            "cause": "faulty relay/PLC",
            "action": "tag out; maintenance"
          },
          {
            "symptom": "cylinder drift",
            "cause": "seal wear",
            "action": "pressure reduce; seal kit"
          },
          {
            "symptom": "E-stop no reset",
            "cause": "circuit open",
            "action": "E-stops reset; interlocks"
          }
        ]
      },
      "emergency": {
        "en": [
          "Hit nearest E-stop; call supervisor",
          "Do not restart until area is safe and inspected",
          "Use fire extinguisher only if trained and fire is small"
        ],
        "hi": [
          "निकटतम E-stop दबाएँ; supervisor को call करें",
          "क्षेत्र safe और inspected होने तक restart न करें",
          "प्रशिक्षित हों और आग छोटी हो तभी extinguisher use करें"
        ],
        "kn": [
          "ಹತ್ತಿರದ E-stop; supervisor call",
          "ಪ್ರದೇಶ safe inspected ವರೆ restart ಬೇಡ",
          "trained ಆಗಿದ್ದರೆ small fire extinguisher use"
        ],
        "or": [
          "ନିକଟତମ E-stop; supervisor call",
          "ଅଞ୍ଚଳ safe inspected ପର୍ଯ୍ୟନ୍ତ restart ନୁହେଁ",
          "trained ଏବଂ small fire extinguisher use"
        ]
      },
      "signoff": {
        "en": "I confirm cold press startup checks and authorization.",
        "hi": "मैं cold press startup checks और authorization confirm करता/करती हूँ।",
        "kn": "cold press startup checks authorization ದೃಢೀಕರಿಸುತ್ತೇನೆ.",
        "or": "cold press startup checks authorization ନିଶ୍ଚିତ କରୁଛି."
      }
    }
  },
  {
    "id": "altendorf-wa8",
    "title": {
      "en": "Altendorf WA 8 Panel Saw",
      "hi": "Altendorf WA 8 पैनल saw",
      "kn": "Altendorf WA 8 ಪ್ಯಾನಲ್ saw",
      "or": "Altendorf WA 8 ପ୍ୟାନେଲ୍ saw"
    },
    "photos": [
      {
        "path": "assets/machines/altendorf-wa8-front.svg",
        "caption": {
          "en": "Sliding table panel saw",
          "hi": "sliding table panel saw",
          "kn": "sliding table panel saw",
          "or": "sliding table panel saw"
        },
        "callouts": []
      },
      {
        "path": "assets/machines/altendorf-wa8-guard.svg",
        "caption": {
          "en": "Blade guard and riving knife",
          "hi": "blade guard और riving knife",
          "kn": "blade guard riving knife",
          "or": "blade guard riving knife"
        },
        "callouts": [
          {
            "x": 45,
            "y": 35,
            "label": {
              "en": "Riving knife",
              "hi": "riving knife",
              "kn": "riving knife",
              "or": "riving knife"
            }
          }
        ]
      }
    ],
    "specs": {
      "Table length": "2800 mm",
      "Blade": "315 mm",
      "Scoring": "Yes",
      "Max height": "80 mm",
      "Dust port": "120 mm @ 3500 m³/h"
    },
    "sections": {
      "purpose": {
        "en": "Rip and cross-cut sheet goods to nested sizes with scoring for laminate faces.",
        "hi": "nested sizes के लिए laminate scoring के साथ rip/cross-cut.",
        "kn": "laminate scoring ಜೊತೆ nested sizes rip/cross-cut.",
        "or": "laminate scoring ସହ nested sizes rip/cross-cut."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hearing protection mandatory",
          "No gloves near blade"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "श्रवण सुरक्षा अनिवार्य",
          "blade के पास gloves नहीं"
        ],
        "kn": [
          "safety shoes",
          "safety glasses",
          "hearing protection mandatory",
          "blade ಹತ್ತಿರ gloves ಬೇಡ"
        ],
        "or": [
          "safety shoes",
          "safety glasses",
          "hearing protection mandatory",
          "blade ପାଖରେ gloves ନୁହେଁ"
        ]
      },
      "safetyZones": {
        "en": [
          "1 m blade exclusion when running",
          "Never reach over blade line",
          "Scoring adjustment only under LOTO"
        ],
        "hi": [
          "running में 1 m exclusion",
          "blade line के ऊपर हाथ नहीं",
          "LOTO under scoring adjust"
        ],
        "kn": [
          "running 1 m exclusion",
          "blade line ಮೇಲೆ reach ಬೇಡ",
          "LOTO under scoring adjust"
        ],
        "or": [
          "running 1 m exclusion",
          "blade line ଉପର reach ନୁହେଁ",
          "LOTO under scoring adjust"
        ]
      },
      "startupChecklist": {
        "en": [
          "Verify guard and riving knife aligned",
          "Check scoring blade height",
          "Test dust extraction airflow",
          "Confirm fence square (5-point)",
          "Inspect push stick available",
          "Log blade tooth count"
        ],
        "hi": [
          "guard/riving aligned",
          "scoring height check",
          "dust airflow test",
          "fence square 5-point",
          "push stick inspect",
          "tooth count log"
        ],
        "kn": [
          "guard/riving aligned",
          "scoring height",
          "dust airflow",
          "fence square",
          "push stick",
          "tooth count log"
        ],
        "or": [
          "guard/riving aligned",
          "scoring height",
          "dust airflow",
          "fence square",
          "push stick",
          "tooth count log"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Wait blade stop before clearing offcuts",
          "Lower blade; key off",
          "Vacuum chips",
          "Lock spindle if blade change",
          "Record panels on shift log"
        ],
        "hi": [
          "blade stop wait",
          "blade lower key off",
          "vacuum chips",
          "spindle lock if change",
          "shift log record"
        ],
        "kn": [
          "blade stop wait",
          "blade lower key off",
          "vacuum",
          "spindle lock",
          "shift log"
        ],
        "or": [
          "blade stop wait",
          "blade lower key off",
          "vacuum",
          "spindle lock",
          "shift log"
        ]
      },
      "dailyInspection": {
        "en": [
          "Listen for arbor bearing whine",
          "Check belt tension",
          "Verify label printer alignment",
          "Inspect anti-kickback pawls"
        ],
        "hi": [
          "bearing whine listen",
          "belt tension check",
          "label printer align",
          "pawls inspect"
        ],
        "kn": [
          "bearing whine",
          "belt tension",
          "label printer",
          "pawls inspect"
        ],
        "or": [
          "bearing whine",
          "belt tension",
          "label printer",
          "pawls inspect"
        ]
      },
      "operationSteps": {
        "en": [
          "Load panel; verify grain arrow on label",
          "Set fence to cut width; double-read dimension",
          "Set scoring depth for laminate only",
          "Start dust collector; open damper",
          "Start blade; wait RPM stable",
          "Feed with push stick — hands past line never",
          "Apply label at outfeed; scan QR",
          "Stack parts on cart by job phase"
        ],
        "hi": [
          "panel load; grain arrow verify",
          "fence cut width; double-read",
          "scoring depth laminate only",
          "dust collector start",
          "blade start RPM stable",
          "push stick feed",
          "outfeed label scan QR",
          "cart stack by phase"
        ],
        "kn": [
          "panel load; grain verify",
          "fence width double-read",
          "scoring laminate only",
          "dust collector start",
          "blade RPM stable",
          "push stick feed",
          "label scan QR",
          "cart stack"
        ],
        "or": [
          "panel load; grain verify",
          "fence width double-read",
          "scoring laminate only",
          "dust collector start",
          "blade RPM stable",
          "push stick feed",
          "label scan QR",
          "cart stack"
        ]
      },
      "commonMistakes": {
        "en": [
          "Free-hand feed without push stick",
          "Cut unlabeled panels",
          "Disable riving knife",
          "Stand in kickback path"
        ],
        "hi": [
          "push stick के बिना feed",
          "unlabeled cut",
          "riving disable",
          "kickback path stand"
        ],
        "kn": [
          "no push stick feed",
          "unlabeled cut",
          "riving disable",
          "kickback path"
        ],
        "or": [
          "no push stick feed",
          "unlabeled cut",
          "riving disable",
          "kickback path"
        ]
      },
      "correctPractice": {
        "en": [
          "Use push stick last 300 mm",
          "Reject unlabeled stock",
          "Keep riving knife aligned",
          "Stand side of blade line"
        ],
        "hi": [
          "last 300 mm push stick",
          "unlabeled reject",
          "riving aligned",
          "side stand"
        ],
        "kn": [
          "last 300 mm push stick",
          "unlabeled reject",
          "riving aligned",
          "side stand"
        ],
        "or": [
          "last 300 mm push stick",
          "unlabeled reject",
          "riving aligned",
          "side stand"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "Length ±0.5 mm vs cutlist",
          "Squareness on sample corner",
          "Chip-free edges",
          "Label readable aligned to grain"
        ],
        "hi": [
          "length ±0.5 mm",
          "squareness sample",
          "chip-free edges",
          "label grain aligned"
        ],
        "kn": [
          "length ±0.5 mm",
          "squareness sample",
          "chip-free edges",
          "label aligned"
        ],
        "or": [
          "length ±0.5 mm",
          "squareness sample",
          "chip-free edges",
          "label aligned"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "Burn marks on face",
            "cause": "Dull blade/slow feed",
            "action": "Sharpen blade; increase feed"
          },
          {
            "symptom": "Scoring too deep",
            "cause": "Scoring height low",
            "action": "Raise 0.1 mm; test waste"
          },
          {
            "symptom": "Kickback on rip",
            "cause": "Fence not parallel",
            "action": "Check fence; featherboard"
          },
          {
            "symptom": "Poor dust pickup",
            "cause": "Blocked hose/damper",
            "action": "Clear hose; open damper"
          },
          {
            "symptom": "Misaligned label",
            "cause": "Loose printer bracket",
            "action": "Re-align; test 3 panels"
          },
          {
            "symptom": "Guard interlock fault",
            "cause": "Door open/switch fault",
            "action": "Close doors; reset; maintenance"
          }
        ],
        "hi": [
          {
            "symptom": "face burn marks",
            "cause": "dull blade/slow feed",
            "action": "blade sharpen; feed increase"
          },
          {
            "symptom": "scoring too deep",
            "cause": "height low",
            "action": "raise 0.1 mm"
          },
          {
            "symptom": "kickback rip",
            "cause": "fence parallel नहीं",
            "action": "fence check; featherboard"
          },
          {
            "symptom": "poor dust",
            "cause": "blocked hose",
            "action": "hose clear; damper open"
          },
          {
            "symptom": "misaligned label",
            "cause": "loose bracket",
            "action": "re-align test"
          },
          {
            "symptom": "guard interlock",
            "cause": "door open",
            "action": "doors close; maintenance"
          }
        ],
        "kn": [
          {
            "symptom": "burn marks",
            "cause": "dull blade/slow feed",
            "action": "sharpen; feed increase"
          },
          {
            "symptom": "scoring too deep",
            "cause": "height low",
            "action": "raise 0.1 mm"
          },
          {
            "symptom": "kickback rip",
            "cause": "fence not parallel",
            "action": "fence check; featherboard"
          },
          {
            "symptom": "poor dust",
            "cause": "blocked hose",
            "action": "hose clear"
          },
          {
            "symptom": "misaligned label",
            "cause": "loose bracket",
            "action": "re-align"
          },
          {
            "symptom": "guard interlock",
            "cause": "door open",
            "action": "doors close; maintenance"
          }
        ],
        "or": [
          {
            "symptom": "burn marks",
            "cause": "dull blade/slow feed",
            "action": "sharpen; feed increase"
          },
          {
            "symptom": "scoring too deep",
            "cause": "height low",
            "action": "raise 0.1 mm"
          },
          {
            "symptom": "kickback rip",
            "cause": "fence not parallel",
            "action": "fence check; featherboard"
          },
          {
            "symptom": "poor dust",
            "cause": "blocked hose",
            "action": "hose clear"
          },
          {
            "symptom": "misaligned label",
            "cause": "loose bracket",
            "action": "re-align"
          },
          {
            "symptom": "guard interlock",
            "cause": "door open",
            "action": "doors close; maintenance"
          }
        ]
      },
      "emergency": {
        "en": [
          "E-stop if kickback; clear area",
          "Do not grab ejected panel until blade stopped",
          "Report all injuries/near-misses"
        ],
        "hi": [
          "kickback E-stop; area clear",
          "blade stop तक panel न छुएं",
          "injuries report"
        ],
        "kn": [
          "kickback E-stop",
          "blade stop wait panel",
          "injuries report"
        ],
        "or": [
          "kickback E-stop",
          "blade stop wait",
          "injuries report"
        ]
      },
      "signoff": {
        "en": "Altendorf WA 8 authorization confirmed.",
        "hi": "Altendorf WA 8 authorization confirm.",
        "kn": "Altendorf WA 8 authorization confirmed.",
        "or": "Altendorf WA 8 authorization confirmed."
      }
    }
  },
  {
    "id": "hebrock-f4",
    "title": {
      "en": "Hebrock F4 Edge Bander",
      "hi": "Hebrock F4 एज बander",
      "kn": "Hebrock F4 Edge Bander",
      "or": "Hebrock F4 Edge Bander"
    },
    "photos": [
      {
        "path": "assets/machines/hebrock-f4-front.svg",
        "caption": {
          "en": "Edge bander — infeed and pressure zone",
          "hi": "edge bander infeed/pressure",
          "kn": "edge bander infeed/pressure",
          "or": "edge bander infeed/pressure"
        },
        "callouts": []
      },
      {
        "path": "assets/machines/hebrock-f4-glue.svg",
        "caption": {
          "en": "Glue pot and temperature control",
          "hi": "glue pot/temperature",
          "kn": "glue pot/temperature",
          "or": "glue pot/temperature"
        },
        "callouts": [
          {
            "x": 50,
            "y": 40,
            "label": {
              "en": "Glue pot",
              "hi": "glue pot",
              "kn": "glue pot",
              "or": "glue pot"
            }
          }
        ]
      }
    ],
    "specs": {
      "Edge height": "10–45 mm",
      "Feed speed": "8–18 m/min",
      "Glue": "EVA hot melt",
      "Trim units": "3 (rough/fine/scraper)",
      "Air pressure": "6 bar min"
    },
    "sections": {
      "purpose": {
        "en": "Apply PVC/ABS edge band to panel edges with glue, trim, and buff to spec.",
        "hi": "PVC/ABS edge band glue/trim/buff spec के अनुसार.",
        "kn": "PVC/ABS edge band glue trim buff spec ಪ್ರಕಾರ.",
        "or": "PVC/ABS edge band glue trim buff spec ଅନୁଯାୟୀ."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hearing protection",
          "Heat-resistant gloves at glue pot"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "श्रवण सुरक्षा",
          "glue pot पर heat-resistant gloves"
        ],
        "kn": [
          "safety shoes",
          "safety glasses",
          "hearing protection",
          "glue pot heat gloves"
        ],
        "or": [
          "safety shoes",
          "safety glasses",
          "hearing protection",
          "glue pot heat gloves"
        ]
      },
      "safetyZones": {
        "en": [
          "Infeed pinch zone — keep fingers clear",
          "Glue pot area >180°C when running",
          "Trim cutter zone guarded"
        ],
        "hi": [
          "pinch zone fingers clear",
          "glue pot >180°C running",
          "trim zone guarded"
        ],
        "kn": [
          "pinch zone clear",
          "glue pot hot",
          "trim guarded"
        ],
        "or": [
          "pinch zone clear",
          "glue pot hot",
          "trim guarded"
        ]
      },
      "startupChecklist": {
        "en": [
          "Verify glue pot temperature at setpoint",
          "Check compressed air ≥6 bar",
          "Inspect trim knives for chip",
          "Confirm dust extraction on",
          "Test emergency cable pull",
          "Log glue batch lot on traveler"
        ],
        "hi": [
          "glue pot temp setpoint",
          "air ≥6 bar",
          "trim knives inspect",
          "dust extraction on",
          "emergency cable test",
          "glue lot log"
        ],
        "kn": [
          "glue pot temp",
          "air ≥6 bar",
          "trim knives",
          "dust on",
          "cable test",
          "glue lot log"
        ],
        "or": [
          "glue pot temp",
          "air ≥6 bar",
          "trim knives",
          "dust on",
          "cable test",
          "glue lot log"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Run off remaining panel in queue",
          "Reduce glue pot to standby temp",
          "Clean glue nozzles per SOP",
          "Vacuum chips from trim zone",
          "Lock out for knife service if needed"
        ],
        "hi": [
          "queue panel finish",
          "glue pot standby",
          "nozzle clean SOP",
          "trim zone vacuum",
          "knife service LOTO"
        ],
        "kn": [
          "queue finish",
          "glue standby",
          "nozzle clean",
          "trim vacuum",
          "knife LOTO"
        ],
        "or": [
          "queue finish",
          "glue standby",
          "nozzle clean",
          "trim vacuum",
          "knife LOTO"
        ]
      },
      "dailyInspection": {
        "en": [
          "Check pressure roller wear pattern",
          "Verify panel thickness sensor cal",
          "Listen for trim motor strain",
          "Confirm buff wheels dressed"
        ],
        "hi": [
          "roller wear check",
          "thickness sensor cal",
          "trim motor listen",
          "buff wheels dressed"
        ],
        "kn": [
          "roller wear",
          "sensor cal",
          "trim motor",
          "buff wheels"
        ],
        "or": [
          "roller wear",
          "sensor cal",
          "trim motor",
          "buff wheels"
        ]
      },
      "operationSteps": {
        "en": [
          "Scan panel; confirm edge material code matches cutlist",
          "Set edge roll on creel; thread through glue pot",
          "Set feed speed per edge width spec",
          "Adjust pressure rollers for panel thickness",
          "Present panel edge to infeed guides square",
          "Monitor glue line at exit — no gaps or squeeze-out",
          "Verify trim and buff quality on first-off",
          "Stack edged panels face-to-face with interleaf"
        ],
        "hi": [
          "panel scan; edge code match",
          "edge roll creel thread",
          "feed speed spec",
          "pressure rollers adjust",
          "infeed square present",
          "glue line monitor",
          "first-off trim buff verify",
          "face-to-face stack interleaf"
        ],
        "kn": [
          "panel scan; edge match",
          "edge roll thread",
          "feed speed",
          "rollers adjust",
          "infeed square",
          "glue line monitor",
          "first-off verify",
          "stack interleaf"
        ],
        "or": [
          "panel scan; edge match",
          "edge roll thread",
          "feed speed",
          "rollers adjust",
          "infeed square",
          "glue line monitor",
          "first-off verify",
          "stack interleaf"
        ]
      },
      "commonMistakes": {
        "en": [
          "Hand-feed thick panels without support roller",
          "Run wrong edge color vs cutlist",
          "Clear jams while running",
          "Leave glue pot at run temp overnight unattended"
        ],
        "hi": [
          "no support roller thick feed",
          "wrong edge color",
          "running jam clear",
          "glue pot run temp overnight"
        ],
        "kn": [
          "no support roller",
          "wrong edge color",
          "running jam clear",
          "glue pot overnight"
        ],
        "or": [
          "no support roller",
          "wrong edge color",
          "running jam clear",
          "glue pot overnight"
        ]
      },
      "correctPractice": {
        "en": [
          "Use support rollers >25 mm thickness",
          "Verify edge SKU before thread-up",
          "LOTO before jam clear",
          "Standby temp when unattended >30 min"
        ],
        "hi": [
          "support rollers >25 mm",
          "edge SKU verify",
          "LOTO jam clear",
          "standby temp unattended"
        ],
        "kn": [
          "support rollers >25 mm",
          "edge SKU verify",
          "LOTO jam clear",
          "standby temp"
        ],
        "or": [
          "support rollers >25 mm",
          "edge SKU verify",
          "LOTO jam clear",
          "standby temp"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "Glue line continuous no voids",
          "Overhang ±0.3 mm after trim",
          "Buff uniform no scorch marks",
          "Edge peel test pass on first-off"
        ],
        "hi": [
          "glue line continuous",
          "overhang ±0.3 mm",
          "buff uniform",
          "peel test pass"
        ],
        "kn": [
          "glue continuous",
          "overhang ±0.3 mm",
          "buff uniform",
          "peel test pass"
        ],
        "or": [
          "glue continuous",
          "overhang ±0.3 mm",
          "buff uniform",
          "peel test pass"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "Glue line gaps",
            "cause": "Low temp or dirty nozzle",
            "action": "Raise temp 5°C; clean nozzle"
          },
          {
            "symptom": "Edge peel at corner",
            "cause": "Insufficient pressure or old glue",
            "action": "Increase roller pressure; fresh glue batch"
          },
          {
            "symptom": "Burn on buff",
            "cause": "Buff wheel glazed",
            "action": "Dress wheel; reduce pressure"
          },
          {
            "symptom": "Trim chatter marks",
            "cause": "Dull trim knife",
            "action": "Rotate or replace knife"
          },
          {
            "symptom": "Panel stop in feed",
            "cause": "Dirty photocell or dust",
            "action": "Clean sensor; check air jet"
          },
          {
            "symptom": "Glue pot smoke",
            "cause": "Over-temperature",
            "action": "Reduce setpoint; verify thermocouple"
          }
        ],
        "hi": [
          {
            "symptom": "glue gaps",
            "cause": "low temp/dirty nozzle",
            "action": "temp +5°C; clean"
          },
          {
            "symptom": "corner peel",
            "cause": "low pressure/old glue",
            "action": "roller pressure; fresh glue"
          },
          {
            "symptom": "buff burn",
            "cause": "wheel glazed",
            "action": "dress wheel"
          },
          {
            "symptom": "trim chatter",
            "cause": "dull knife",
            "action": "replace knife"
          },
          {
            "symptom": "feed stop",
            "cause": "dirty photocell",
            "action": "clean sensor"
          },
          {
            "symptom": "glue pot smoke",
            "cause": "over-temp",
            "action": "reduce setpoint; thermocouple"
          }
        ],
        "kn": [
          {
            "symptom": "glue gaps",
            "cause": "low temp/nozzle",
            "action": "temp +5°C; clean"
          },
          {
            "symptom": "corner peel",
            "cause": "low pressure/old glue",
            "action": "pressure; fresh glue"
          },
          {
            "symptom": "buff burn",
            "cause": "wheel glazed",
            "action": "dress wheel"
          },
          {
            "symptom": "trim chatter",
            "cause": "dull knife",
            "action": "replace knife"
          },
          {
            "symptom": "feed stop",
            "cause": "dirty sensor",
            "action": "clean"
          },
          {
            "symptom": "glue smoke",
            "cause": "over-temp",
            "action": "reduce setpoint"
          }
        ],
        "or": [
          {
            "symptom": "glue gaps",
            "cause": "low temp/nozzle",
            "action": "temp +5°C; clean"
          },
          {
            "symptom": "corner peel",
            "cause": "low pressure/old glue",
            "action": "pressure; fresh glue"
          },
          {
            "symptom": "buff burn",
            "cause": "wheel glazed",
            "action": "dress wheel"
          },
          {
            "symptom": "trim chatter",
            "cause": "dull knife",
            "action": "replace knife"
          },
          {
            "symptom": "feed stop",
            "cause": "dirty sensor",
            "action": "clean"
          },
          {
            "symptom": "glue smoke",
            "cause": "over-temp",
            "action": "reduce setpoint"
          }
        ]
      },
      "emergency": {
        "en": [
          "Hit nearest E-stop; call supervisor",
          "Do not restart until area is safe and inspected",
          "Use fire extinguisher only if trained and fire is small"
        ],
        "hi": [
          "निकटतम E-stop दबाएँ; supervisor को call करें",
          "क्षेत्र safe और inspected होने तक restart न करें",
          "प्रशिक्षित हों और आग छोटी हो तभी extinguisher use करें"
        ],
        "kn": [
          "ಹತ್ತಿರದ E-stop; supervisor call",
          "ಪ್ರದೇಶ safe inspected ವರೆ restart ಬೇಡ",
          "trained ಆಗಿದ್ದರೆ small fire extinguisher use"
        ],
        "or": [
          "ନିକଟତମ E-stop; supervisor call",
          "ଅଞ୍ଚଳ safe inspected ପର୍ଯ୍ୟନ୍ତ restart ନୁହେଁ",
          "trained ଏବଂ small fire extinguisher use"
        ]
      },
      "signoff": {
        "en": "Hebrock F4 edge bander authorization confirmed.",
        "hi": "Hebrock F4 authorization confirm.",
        "kn": "Hebrock F4 authorization confirmed.",
        "or": "Hebrock F4 authorization confirmed."
      }
    }
  },
  {
    "id": "multi-boring-3head",
    "title": {
      "en": "3-Head Multi Boring Machine",
      "hi": "3-Head मल्टी बoring",
      "kn": "3-Head Multi Boring",
      "or": "3-Head Multi Boring"
    },
    "photos": [
      {
        "path": "assets/machines/multi-boring-front.svg",
        "caption": {
          "en": "Line boring — 32 mm system",
          "hi": "32 mm line boring",
          "kn": "32 mm line boring",
          "or": "32 mm line boring"
        },
        "callouts": []
      },
      {
        "path": "assets/machines/multi-boring-heads.svg",
        "caption": {
          "en": "Three drill heads — spacing bars",
          "hi": "तीन drill heads",
          "kn": "ಮೂರು drill heads",
          "or": "ତିନି drill heads"
        },
        "callouts": [
          {
            "x": 35,
            "y": 45,
            "label": {
              "en": "Head 1",
              "hi": "head 1",
              "kn": "head 1",
              "or": "head 1"
            }
          },
          {
            "x": 65,
            "y": 45,
            "label": {
              "en": "Head 3",
              "hi": "head 3",
              "kn": "head 3",
              "or": "head 3"
            }
          }
        ]
      }
    ],
    "specs": {
      "System": "32 mm",
      "Heads": "3 vertical",
      "Max panel": "2440 × 1220 mm",
      "Spindle": "3000 rpm",
      "Air": "6 bar"
    },
    "sections": {
      "purpose": {
        "en": "Drill shelf pin, hinge, and dowel holes per CNC/boring program for carcass sides.",
        "hi": "carcass sides के लिए shelf pin/hinge/dowel holes drill.",
        "kn": "carcass sides shelf pin hinge dowel drill.",
        "or": "carcass sides shelf pin hinge dowel drill."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hearing protection",
          "No loose clothing/jewelry"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "श्रवण सुरक्षा",
          "ढीले कपड़े/गहने नहीं"
        ],
        "kn": [
          "ಸುರಕ್ಷತಾ shoes",
          "ಸುರಕ್ಷತಾ glasses",
          "ಶ್ರವಣ ಸುರಕ್ಷತೆ",
          "ಸಡಿಗಾದ ಬಟ್ಟೆ/ಆಭರಣ ಬೇಡ"
        ],
        "or": [
          "ସୁରକ୍ଷା shoes",
          "ସୁରକ୍ଷା glasses",
          "ଶ୍ରବଣ ସୁରକ୍ଷା",
          "ଢିଲା ପୋଷାକ/ଗହଣା ନୁହେଁ"
        ]
      },
      "safetyZones": {
        "en": [
          "Drill zone — hands outside fence during cycle",
          "Pneumatic clamp pinch points",
          "Overhead head travel zone"
        ],
        "hi": [
          "drill zone hands outside",
          "clamp pinch points",
          "head travel zone"
        ],
        "kn": [
          "drill zone clear",
          "clamp pinch",
          "head travel"
        ],
        "or": [
          "drill zone clear",
          "clamp pinch",
          "head travel"
        ]
      },
      "startupChecklist": {
        "en": [
          "Verify drill bits sharp and seated",
          "Check 32 mm spacing bar calibration",
          "Test clamps and vacuum hold",
          "Confirm program matches panel label",
          "Air pressure ≥6 bar",
          "Emergency stop test"
        ],
        "hi": [
          "bits sharp seated",
          "32 mm bar cal",
          "clamps vacuum test",
          "program label match",
          "air ≥6 bar",
          "E-stop test"
        ],
        "kn": [
          "bits sharp",
          "32 mm cal",
          "clamps vacuum",
          "program match",
          "air ≥6 bar",
          "E-stop test"
        ],
        "or": [
          "bits sharp",
          "32 mm cal",
          "clamps vacuum",
          "program match",
          "air ≥6 bar",
          "E-stop test"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Complete queued panels",
          "Return heads to home",
          "Vacuum table chips",
          "Lock out for bit change",
          "Log bit changes in book"
        ],
        "hi": [
          "queue complete",
          "heads home",
          "vacuum chips",
          "LOTO bit change",
          "bit change log"
        ],
        "kn": [
          "queue complete",
          "heads home",
          "vacuum chips",
          "LOTO bit change",
          "bit log"
        ],
        "or": [
          "queue complete",
          "heads home",
          "vacuum chips",
          "LOTO bit change",
          "bit log"
        ]
      },
      "dailyInspection": {
        "en": [
          "Inspect vacuum cups for wear",
          "Check depth stop settings on sample",
          "Verify dust hood airflow",
          "Confirm waste bin not overfull"
        ],
        "hi": [
          "vacuum cups wear",
          "depth stop sample",
          "dust hood airflow",
          "waste bin level"
        ],
        "kn": [
          "vacuum cups",
          "depth stop sample",
          "dust airflow",
          "waste bin"
        ],
        "or": [
          "vacuum cups",
          "depth stop sample",
          "dust airflow",
          "waste bin"
        ]
      },
      "operationSteps": {
        "en": [
          "Scan panel QR; load program by job ID",
          "Place panel against fence and datum pins",
          "Confirm face orientation vs program",
          "Activate vacuum/clamps; verify hold OK",
          "Dry cycle if available or single-hole test on waste",
          "Run full cycle; stand clear of drill zone",
          "Blow off chips; inspect hole depth on first-off",
          "Stack panel on bore cart; mark complete on traveler"
        ],
        "hi": [
          "QR scan; program load",
          "panel fence datum",
          "face orientation verify",
          "vacuum/clamps hold OK",
          "dry cycle/waste test",
          "full cycle clear zone",
          "chips blow; first-off depth",
          "cart stack; traveler complete"
        ],
        "kn": [
          "QR scan; program load",
          "fence datum",
          "face verify",
          "clamps hold",
          "dry cycle test",
          "full cycle clear",
          "first-off depth",
          "cart stack traveler"
        ],
        "or": [
          "QR scan; program load",
          "fence datum",
          "face verify",
          "clamps hold",
          "dry cycle test",
          "full cycle clear",
          "first-off depth",
          "cart stack traveler"
        ]
      },
      "commonMistakes": {
        "en": [
          "Hand inside clamp during cycle",
          "Run program without label match",
          "Bore on wrong face orientation",
          "Leave dull bits in service"
        ],
        "hi": [
          "hand in clamp cycle",
          "no label match program",
          "wrong face orientation",
          "dull bits left"
        ],
        "kn": [
          "hand in clamp",
          "no label match",
          "wrong face",
          "dull bits"
        ],
        "or": [
          "hand in clamp",
          "no label match",
          "wrong face",
          "dull bits"
        ]
      },
      "correctPractice": {
        "en": [
          "Hands clear before cycle start",
          "Label-program match mandatory",
          "Mark face with shop standard arrow",
          "Change bits at scheduled interval"
        ],
        "hi": [
          "hands clear start",
          "label-program match",
          "face arrow mark",
          "bit change interval"
        ],
        "kn": [
          "hands clear",
          "label match",
          "face arrow",
          "bit interval"
        ],
        "or": [
          "hands clear",
          "label match",
          "face arrow",
          "bit interval"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "Hole depth ±0.2 mm on gauge check",
          "Spacing 32 mm ±0.1 mm",
          "No blow-out on back face",
          "Program ID on traveler signed"
        ],
        "hi": [
          "depth ±0.2 mm",
          "spacing 32 mm ±0.1 mm",
          "no back blow-out",
          "program ID signed"
        ],
        "kn": [
          "depth ±0.2 mm",
          "spacing ±0.1 mm",
          "no blow-out",
          "program signed"
        ],
        "or": [
          "depth ±0.2 mm",
          "spacing ±0.1 mm",
          "no blow-out",
          "program signed"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "Blow-out on back face",
            "cause": "Dull bit or feed too fast",
            "action": "Replace bit; reduce feed"
          },
          {
            "symptom": "Panel moves during cycle",
            "cause": "Low vacuum or worn cups",
            "action": "Clean cups; replace worn pads"
          },
          {
            "symptom": "Wrong hole spacing",
            "cause": "Spacing bar loose",
            "action": "Re-calibrate bar; verify program"
          },
          {
            "symptom": "Shallow holes",
            "cause": "Depth stop slipped",
            "action": "Reset depth stop; test sample"
          },
          {
            "symptom": "Program not found",
            "cause": "Wrong barcode scan",
            "action": "Re-scan; verify job open in CAM"
          },
          {
            "symptom": "Head collision alarm",
            "cause": "Panel thickness mismatch",
            "action": "Verify thickness input; remeasure panel"
          }
        ],
        "hi": [
          {
            "symptom": "back blow-out",
            "cause": "dull bit/fast feed",
            "action": "replace bit; reduce feed"
          },
          {
            "symptom": "panel moves",
            "cause": "low vacuum/worn cups",
            "action": "clean cups; replace pads"
          },
          {
            "symptom": "wrong spacing",
            "cause": "bar loose",
            "action": "re-calibrate bar"
          },
          {
            "symptom": "shallow holes",
            "cause": "depth stop slipped",
            "action": "reset depth stop"
          },
          {
            "symptom": "program not found",
            "cause": "wrong scan",
            "action": "re-scan; verify CAM"
          },
          {
            "symptom": "head collision",
            "cause": "thickness mismatch",
            "action": "verify thickness; remeasure"
          }
        ],
        "kn": [
          {
            "symptom": "back blow-out",
            "cause": "dull bit",
            "action": "replace bit"
          },
          {
            "symptom": "panel moves",
            "cause": "low vacuum",
            "action": "clean cups"
          },
          {
            "symptom": "wrong spacing",
            "cause": "bar loose",
            "action": "re-calibrate"
          },
          {
            "symptom": "shallow holes",
            "cause": "depth slipped",
            "action": "reset depth"
          },
          {
            "symptom": "program not found",
            "cause": "wrong scan",
            "action": "re-scan CAM"
          },
          {
            "symptom": "collision alarm",
            "cause": "thickness mismatch",
            "action": "verify thickness"
          }
        ],
        "or": [
          {
            "symptom": "back blow-out",
            "cause": "dull bit",
            "action": "replace bit"
          },
          {
            "symptom": "panel moves",
            "cause": "low vacuum",
            "action": "clean cups"
          },
          {
            "symptom": "wrong spacing",
            "cause": "bar loose",
            "action": "re-calibrate"
          },
          {
            "symptom": "shallow holes",
            "cause": "depth slipped",
            "action": "reset depth"
          },
          {
            "symptom": "program not found",
            "cause": "wrong scan",
            "action": "re-scan CAM"
          },
          {
            "symptom": "collision alarm",
            "cause": "thickness mismatch",
            "action": "verify thickness"
          }
        ]
      },
      "emergency": {
        "en": [
          "Hit nearest E-stop; call supervisor",
          "Do not restart until area is safe and inspected",
          "Use fire extinguisher only if trained and fire is small"
        ],
        "hi": [
          "निकटतम E-stop दबाएँ; supervisor को call करें",
          "क्षेत्र safe और inspected होने तक restart न करें",
          "प्रशिक्षित हों और आग छोटी हो तभी extinguisher use करें"
        ],
        "kn": [
          "ಹತ್ತಿರದ E-stop; supervisor call",
          "ಪ್ರದೇಶ safe inspected ವರೆ restart ಬೇಡ",
          "trained ಆಗಿದ್ದರೆ small fire extinguisher use"
        ],
        "or": [
          "ନିକଟତମ E-stop; supervisor call",
          "ଅଞ୍ଚଳ safe inspected ପର୍ଯ୍ୟନ୍ତ restart ନୁହେଁ",
          "trained ଏବଂ small fire extinguisher use"
        ]
      },
      "signoff": {
        "en": "Multi boring machine authorization confirmed.",
        "hi": "Multi boring authorization confirm.",
        "kn": "Multi boring authorization confirmed.",
        "or": "Multi boring authorization confirmed."
      }
    }
  },
  {
    "id": "pin-router",
    "title": {
      "en": "Pin Router (Laminate Trim)",
      "hi": "Pin Router (laminate trim)",
      "kn": "Pin Router (laminate trim)",
      "or": "Pin Router (laminate trim)"
    },
    "photos": [
      {
        "path": "assets/machines/pin-router-front.svg",
        "caption": {
          "en": "Overhead pin router for laminate flush trim",
          "hi": "overhead pin router laminate trim",
          "kn": "overhead pin router laminate trim",
          "or": "overhead pin router laminate trim"
        },
        "callouts": [
          {
            "x": 50,
            "y": 35,
            "label": {
              "en": "Pin guide",
              "hi": "pin guide",
              "kn": "pin guide",
              "or": "pin guide"
            }
          },
          {
            "x": 40,
            "y": 60,
            "label": {
              "en": "Collet guard",
              "hi": "collet guard",
              "kn": "collet guard",
              "or": "collet guard"
            }
          }
        ]
      }
    ],
    "specs": {
      "Collet": "1/2 inch",
      "Speed": "18000 rpm max",
      "Pin sizes": "6–10 mm",
      "Dust": "Connected mandatory"
    },
    "sections": {
      "purpose": {
        "en": "Flush-trim laminate overhang on shaped workpieces using template and pin guide.",
        "hi": "template/pin guide से laminate overhang flush-trim.",
        "kn": "template pin guide laminate flush-trim.",
        "or": "template pin guide laminate flush-trim."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hearing protection",
          "Dust mask if MDF/laminate dust"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "श्रवण सुरक्षा",
          "MDF/laminate dust mask"
        ],
        "kn": [
          "safety shoes",
          "glasses",
          "hearing protection",
          "dust mask"
        ],
        "or": [
          "safety shoes",
          "glasses",
          "hearing protection",
          "dust mask"
        ]
      },
      "safetyZones": {
        "en": [
          "Bit zone — never freehand without template",
          "Pin must fully seat in template hole",
          "Collet guard adjusted to ≤3 mm clearance"
        ],
        "hi": [
          "bit zone template mandatory",
          "pin fully seat",
          "guard ≤3 mm clearance"
        ],
        "kn": [
          "bit zone template only",
          "pin full seat",
          "guard ≤3 mm"
        ],
        "or": [
          "bit zone template only",
          "pin full seat",
          "guard ≤3 mm"
        ]
      },
      "startupChecklist": {
        "en": [
          "Inspect bit sharpness and collet tightness",
          "Verify template pin matches bit bearing",
          "Test dust collection at shroud",
          "Confirm workholding clamps secure",
          "Check router table level",
          "E-stop functional test"
        ],
        "hi": [
          "bit/collet inspect",
          "pin bearing match",
          "dust shroud test",
          "clamps secure",
          "table level",
          "E-stop test"
        ],
        "kn": [
          "bit/collet inspect",
          "pin match",
          "dust test",
          "clamps secure",
          "table level",
          "E-stop test"
        ],
        "or": [
          "bit/collet inspect",
          "pin match",
          "dust test",
          "clamps secure",
          "table level",
          "E-stop test"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Allow spindle stop before bit change",
          "Vacuum table and floor",
          "Store templates on rack",
          "Lock spindle switch off"
        ],
        "hi": [
          "spindle stop bit change",
          "vacuum table/floor",
          "templates rack",
          "spindle lock off"
        ],
        "kn": [
          "spindle stop",
          "vacuum",
          "templates rack",
          "spindle lock"
        ],
        "or": [
          "spindle stop",
          "vacuum",
          "templates rack",
          "spindle lock"
        ]
      },
      "dailyInspection": {
        "en": [
          "Check template for wear at pin holes",
          "Verify bit projection vs sample scrap",
          "Listen for bearing rumble in guide",
          "Confirm anti-tip supports in place"
        ],
        "hi": [
          "template pin wear",
          "bit projection scrap",
          "bearing rumble listen",
          "anti-tip supports"
        ],
        "kn": [
          "template wear",
          "bit projection",
          "bearing listen",
          "anti-tip supports"
        ],
        "or": [
          "template wear",
          "bit projection",
          "bearing listen",
          "anti-tip supports"
        ]
      },
      "operationSteps": {
        "en": [
          "Select correct template for part number",
          "Mount workpiece; clamp all hold points",
          "Install matching pin in router base",
          "Set bit height on scrap — flush to substrate",
          "Start dust collector",
          "Start router; allow full RPM",
          "Feed steadily — do not pause mid-cut on curve",
          "Inspect edge for chip-out; deburr if needed"
        ],
        "hi": [
          "template select part number",
          "workpiece clamp all points",
          "matching pin install",
          "bit height scrap flush",
          "dust collector start",
          "router full RPM",
          "steady feed no pause curve",
          "chip-out inspect deburr"
        ],
        "kn": [
          "template select",
          "workpiece clamp",
          "pin install",
          "bit height scrap",
          "dust start",
          "full RPM",
          "steady feed",
          "inspect deburr"
        ],
        "or": [
          "template select",
          "workpiece clamp",
          "pin install",
          "bit height scrap",
          "dust start",
          "full RPM",
          "steady feed",
          "inspect deburr"
        ]
      },
      "commonMistakes": {
        "en": [
          "Freehand routing without template",
          "Worn pin causing template slop",
          "Climb-cut on fragile laminate",
          "Loose collet"
        ],
        "hi": [
          "freehand no template",
          "worn pin slop",
          "climb-cut fragile laminate",
          "loose collet"
        ],
        "kn": [
          "freehand no template",
          "worn pin",
          "climb-cut laminate",
          "loose collet"
        ],
        "or": [
          "freehand no template",
          "worn pin",
          "climb-cut laminate",
          "loose collet"
        ]
      },
      "correctPractice": {
        "en": [
          "Template mandatory for every part",
          "Replace pin when play >0.2 mm",
          "Conventional cut on visible face",
          "Torque collet each bit change"
        ],
        "hi": [
          "template mandatory",
          "pin replace >0.2 mm play",
          "conventional cut visible face",
          "collet torque each change"
        ],
        "kn": [
          "template mandatory",
          "pin replace play",
          "conventional cut",
          "collet torque"
        ],
        "or": [
          "template mandatory",
          "pin replace play",
          "conventional cut",
          "collet torque"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "Flush trim ±0.1 mm feeler check",
          "No chip-out >1 mm on visible face",
          "Template ID logged on traveler",
          "Bit change recorded if replaced"
        ],
        "hi": [
          "feeler ±0.1 mm flush",
          "chip-out ≤1 mm visible",
          "template ID logged",
          "bit change recorded"
        ],
        "kn": [
          "feeler ±0.1 mm",
          "chip-out ≤1 mm",
          "template ID logged",
          "bit recorded"
        ],
        "or": [
          "feeler ±0.1 mm",
          "chip-out ≤1 mm",
          "template ID logged",
          "bit recorded"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "Burning/smoke",
            "cause": "Dull bit or feed too slow",
            "action": "Sharpen/replace bit; increase feed"
          },
          {
            "symptom": "Template slip",
            "cause": "Worn pin or wrong pin size",
            "action": "Replace pin; verify diameter"
          },
          {
            "symptom": "Chip-out on corner",
            "cause": "Climb-cut or fast feed",
            "action": "Conventional cut; slower on corners"
          },
          {
            "symptom": "Collet marks on bit shank",
            "cause": "Under-torqued collet",
            "action": "Clean collet; proper torque wrench"
          },
          {
            "symptom": "Router trips breaker",
            "cause": "Extension cord or dull bit",
            "action": "Direct outlet; check bit sharpness"
          },
          {
            "symptom": "Uneven flush trim",
            "cause": "Bit height drift",
            "action": "Re-set height on scrap; lock depth"
          }
        ],
        "hi": [
          {
            "symptom": "burning/smoke",
            "cause": "dull bit/slow feed",
            "action": "sharpen bit; feed increase"
          },
          {
            "symptom": "template slip",
            "cause": "worn pin/wrong size",
            "action": "replace pin"
          },
          {
            "symptom": "corner chip-out",
            "cause": "climb-cut/fast feed",
            "action": "conventional cut; slower"
          },
          {
            "symptom": "collet marks",
            "cause": "under-torqued",
            "action": "clean collet; torque"
          },
          {
            "symptom": "trips breaker",
            "cause": "cord/dull bit",
            "action": "direct outlet; bit check"
          },
          {
            "symptom": "uneven flush",
            "cause": "bit height drift",
            "action": "re-set on scrap"
          }
        ],
        "kn": [
          {
            "symptom": "burning",
            "cause": "dull bit/slow feed",
            "action": "sharpen bit"
          },
          {
            "symptom": "template slip",
            "cause": "worn pin",
            "action": "replace pin"
          },
          {
            "symptom": "corner chip-out",
            "cause": "climb-cut",
            "action": "conventional slower"
          },
          {
            "symptom": "collet marks",
            "cause": "under-torqued",
            "action": "clean collet; torque"
          },
          {
            "symptom": "trips breaker",
            "cause": "cord/dull bit",
            "action": "direct outlet; bit check"
          },
          {
            "symptom": "uneven flush",
            "cause": "height drift",
            "action": "re-set scrap"
          }
        ],
        "or": [
          {
            "symptom": "burning",
            "cause": "dull bit/slow feed",
            "action": "sharpen bit"
          },
          {
            "symptom": "template slip",
            "cause": "worn pin",
            "action": "replace pin"
          },
          {
            "symptom": "corner chip-out",
            "cause": "climb-cut",
            "action": "conventional slower"
          },
          {
            "symptom": "collet marks",
            "cause": "under-torqued",
            "action": "clean collet; torque"
          },
          {
            "symptom": "trips breaker",
            "cause": "cord/dull bit",
            "action": "direct outlet; bit check"
          },
          {
            "symptom": "uneven flush",
            "cause": "height drift",
            "action": "re-set scrap"
          }
        ]
      },
      "emergency": {
        "en": [
          "Hit nearest E-stop; call supervisor",
          "Do not restart until area is safe and inspected",
          "Use fire extinguisher only if trained and fire is small"
        ],
        "hi": [
          "निकटतम E-stop दबाएँ; supervisor को call करें",
          "क्षेत्र safe और inspected होने तक restart न करें",
          "प्रशिक्षित हों और आग छोटी हो तभी extinguisher use करें"
        ],
        "kn": [
          "ಹತ್ತಿರದ E-stop; supervisor call",
          "ಪ್ರದೇಶ safe inspected ವರೆ restart ಬೇಡ",
          "trained ಆಗಿದ್ದರೆ small fire extinguisher use"
        ],
        "or": [
          "ନିକଟତମ E-stop; supervisor call",
          "ଅଞ୍ଚଳ safe inspected ପର୍ଯ୍ୟନ୍ତ restart ନୁହେଁ",
          "trained ଏବଂ small fire extinguisher use"
        ]
      },
      "signoff": {
        "en": "Pin router authorization confirmed.",
        "hi": "Pin router authorization confirm.",
        "kn": "Pin router authorization confirmed.",
        "or": "Pin router authorization confirmed."
      }
    }
  },
  {
    "id": "cnc-router",
    "title": {
      "en": "CNC Router — 3-Axis Vacuum Table",
      "hi": "CNC Router — 3-axis vacuum",
      "kn": "CNC Router — 3-axis vacuum",
      "or": "CNC Router — 3-axis vacuum"
    },
    "photos": [
      {
        "path": "assets/machines/cnc-router-front.svg",
        "caption": {
          "en": "Vacuum table CNC — gantry and pods",
          "hi": "vacuum table CNC gantry",
          "kn": "vacuum table CNC gantry",
          "or": "vacuum table CNC gantry"
        },
        "callouts": []
      },
      {
        "path": "assets/machines/cnc-router-spindle.svg",
        "caption": {
          "en": "Spindle, collet, and tool length sensor",
          "hi": "spindle collet tool sensor",
          "kn": "spindle collet tool sensor",
          "or": "spindle collet tool sensor"
        },
        "callouts": [
          {
            "x": 55,
            "y": 40,
            "label": {
              "en": "Spindle",
              "hi": "spindle",
              "kn": "spindle",
              "or": "spindle"
            }
          },
          {
            "x": 30,
            "y": 65,
            "label": {
              "en": "Tool setter",
              "hi": "tool setter",
              "kn": "tool setter",
              "or": "tool setter"
            }
          }
        ]
      }
    ],
    "specs": {
      "Table": "3660 × 2140 mm",
      "Spindle": "9 kW HSD",
      "Tool changer": "8 positions",
      "Vacuum": "Multi-zone",
      "Control": "Alphacam / NC Studio"
    },
    "sections": {
      "purpose": {
        "en": "Nest and machine panel profiles, dados, and hardware pockets from approved CAM programs.",
        "hi": "approved CAM programs से panel profiles/dados/pockets machine.",
        "kn": "approved CAM programs panel profiles dados pockets.",
        "or": "approved CAM programs panel profiles dados pockets."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hearing protection",
          "No loose clothing/jewelry"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "श्रवण सुरक्षा",
          "ढीले कपड़े/गहने नहीं"
        ],
        "kn": [
          "ಸುರಕ್ಷತಾ shoes",
          "ಸುರಕ್ಷತಾ glasses",
          "ಶ್ರವಣ ಸುರಕ್ಷತೆ",
          "ಸಡಿಗಾದ ಬಟ್ಟೆ/ಆಭರಣ ಬೇಡ"
        ],
        "or": [
          "ସୁରକ୍ଷା shoes",
          "ସୁରକ୍ଷା glasses",
          "ଶ୍ରବଣ ସୁରକ୍ଷା",
          "ଢିଲା ପୋଷାକ/ଗହଣା ନୁହେଁ"
        ]
      },
      "safetyZones": {
        "en": [
          "Machine enclosure closed during auto run",
          "Tool change zone interlocked",
          "Vacuum loss — panel can shift unexpectedly"
        ],
        "hi": [
          "enclosure closed auto run",
          "tool change interlocked",
          "vacuum loss panel shift"
        ],
        "kn": [
          "enclosure closed",
          "tool change interlock",
          "vacuum loss shift"
        ],
        "or": [
          "enclosure closed",
          "tool change interlock",
          "vacuum loss shift"
        ]
      },
      "startupChecklist": {
        "en": [
          "Verify vacuum pump oil and filter",
          "Home all axes; check spindle warm-up",
          "Confirm correct program loaded by job ID",
          "Inspect spoilboard surface — fly cut if needed",
          "Tool lengths measured at setter",
          "Dust collector on; damper open"
        ],
        "hi": [
          "vacuum pump oil/filter",
          "axes home spindle warm-up",
          "program job ID loaded",
          "spoilboard inspect",
          "tool lengths setter",
          "dust collector damper open"
        ],
        "kn": [
          "vacuum pump check",
          "axes home warm-up",
          "program loaded",
          "spoilboard inspect",
          "tool lengths",
          "dust damper open"
        ],
        "or": [
          "vacuum pump check",
          "axes home warm-up",
          "program loaded",
          "spoilboard inspect",
          "tool lengths",
          "dust damper open"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Finish current sheet if safe",
          "Return spindle to tool change position",
          "Release vacuum; remove sheet",
          "Run table clean cycle",
          "Log tool life if limit reached",
          "Power down per weekend schedule if applicable"
        ],
        "hi": [
          "sheet finish safe",
          "spindle tool change pos",
          "vacuum release remove sheet",
          "table clean cycle",
          "tool life log",
          "weekend power down"
        ],
        "kn": [
          "sheet finish",
          "spindle tool change",
          "vacuum release",
          "clean cycle",
          "tool life log",
          "weekend power down"
        ],
        "or": [
          "sheet finish",
          "spindle tool change",
          "vacuum release",
          "clean cycle",
          "tool life log",
          "weekend power down"
        ]
      },
      "dailyInspection": {
        "en": [
          "Check pod placement vs program sheet",
          "Verify hold-down adequacy on small parts",
          "Listen for vacuum leak hiss",
          "Confirm coolant/air mist if aluminum"
        ],
        "hi": [
          "pod placement program",
          "hold-down small parts",
          "vacuum leak listen",
          "coolant mist aluminum"
        ],
        "kn": [
          "pod placement",
          "hold-down small parts",
          "vacuum leak",
          "coolant mist"
        ],
        "or": [
          "pod placement",
          "hold-down small parts",
          "vacuum leak",
          "coolant mist"
        ]
      },
      "operationSteps": {
        "en": [
          "Load sheet on spoilboard; align to fence pins",
          "Select vacuum zones per nest map",
          "Load CAM file; verify tool list vs setup sheet",
          "Run single-line dry run at Z safe if first setup",
          "Zero tool lengths at setter for each tool used",
          "Start cycle; monitor first tool entry on waste corner",
          "Observe hold on small parts — pause if shift detected",
          "Unload; deburr tabs; stack labeled parts on cart"
        ],
        "hi": [
          "sheet load align pins",
          "vacuum zones nest map",
          "CAM file tool list verify",
          "dry run Z safe first setup",
          "tool lengths zero setter",
          "cycle start monitor first tool",
          "small parts hold monitor pause if shift",
          "unload deburr tabs cart stack"
        ],
        "kn": [
          "sheet load pins",
          "vacuum zones map",
          "CAM tool list verify",
          "dry run Z safe",
          "tool zero setter",
          "cycle start monitor",
          "small parts monitor pause",
          "unload deburr cart"
        ],
        "or": [
          "sheet load pins",
          "vacuum zones map",
          "CAM tool list verify",
          "dry run Z safe",
          "tool zero setter",
          "cycle start monitor",
          "small parts monitor pause",
          "unload deburr cart"
        ]
      },
      "commonMistakes": {
        "en": [
          "Open door during auto cycle",
          "Override vacuum interlock",
          "Run unapproved CAM from USB",
          "Leave spindle warm-up skipped on cold start"
        ],
        "hi": [
          "door open auto cycle",
          "vacuum interlock override",
          "unapproved CAM USB",
          "skip spindle warm-up"
        ],
        "kn": [
          "door open cycle",
          "vacuum override",
          "unapproved CAM USB",
          "skip warm-up"
        ],
        "or": [
          "door open cycle",
          "vacuum override",
          "unapproved CAM USB",
          "skip warm-up"
        ]
      },
      "correctPractice": {
        "en": [
          "Door closed until cycle complete",
          "Report vacuum faults before next sheet",
          "CAM only from released job folder",
          "Full spindle warm-up per manual"
        ],
        "hi": [
          "door closed complete",
          "vacuum faults report",
          "CAM released folder only",
          "spoilboard warm-up per manual"
        ],
        "kn": [
          "door closed",
          "vacuum faults report",
          "CAM released only",
          "warm-up per manual"
        ],
        "or": [
          "door closed",
          "vacuum faults report",
          "CAM released only",
          "warm-up per manual"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "Profile size ±0.3 mm vs drawing",
          "Clean cuts no uncut tabs left",
          "Small part retained on table",
          "Tool comp recorded on setup sheet"
        ],
        "hi": [
          "profile ±0.3 mm",
          "clean cuts no tabs",
          "small part retained",
          "tool comp setup sheet"
        ],
        "kn": [
          "profile ±0.3 mm",
          "clean cuts",
          "small part retained",
          "tool comp recorded"
        ],
        "or": [
          "profile ±0.3 mm",
          "clean cuts",
          "small part retained",
          "tool comp recorded"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "Parts shift during cut",
            "cause": "Insufficient vacuum/hold-down",
            "action": "Add pods; tab larger; check pump"
          },
          {
            "symptom": "Tool broke mid-program",
            "cause": "Feed too high or collet loose",
            "action": "Reduce feed; torque collet; replace tool"
          },
          {
            "symptom": "Steps visible on curve",
            "cause": "Tool path tolerance too loose",
            "action": "Re-post with finer tolerance"
          },
          {
            "symptom": "Spindle overload alarm",
            "cause": "Dull tool or plunging too fast",
            "action": "Replace tool; reduce plunge rate"
          },
          {
            "symptom": "Wrong depth on dados",
            "cause": "Tool length not updated",
            "action": "Re-measure at setter; update offset"
          },
          {
            "symptom": "Vacuum pump overheat",
            "cause": "Filter clogged or long cycle",
            "action": "Clean filter; allow cool-down interval"
          }
        ],
        "hi": [
          {
            "symptom": "parts shift",
            "cause": "low vacuum/hold-down",
            "action": "add pods; tab larger"
          },
          {
            "symptom": "tool broke",
            "cause": "feed high/collet loose",
            "action": "reduce feed; torque collet"
          },
          {
            "symptom": "steps on curve",
            "cause": "tolerance loose",
            "action": "re-post finer tolerance"
          },
          {
            "symptom": "spindle overload",
            "cause": "dull tool/fast plunge",
            "action": "replace tool; reduce plunge"
          },
          {
            "symptom": "wrong dado depth",
            "cause": "tool length not updated",
            "action": "re-measure setter"
          },
          {
            "symptom": "pump overheat",
            "cause": "filter clogged",
            "action": "clean filter; cool-down"
          }
        ],
        "kn": [
          {
            "symptom": "parts shift",
            "cause": "low vacuum",
            "action": "add pods; tab larger"
          },
          {
            "symptom": "tool broke",
            "cause": "feed/collet",
            "action": "reduce feed; torque"
          },
          {
            "symptom": "steps curve",
            "cause": "tolerance loose",
            "action": "re-post finer"
          },
          {
            "symptom": "spindle overload",
            "cause": "dull/fast plunge",
            "action": "replace tool"
          },
          {
            "symptom": "wrong depth",
            "cause": "tool length stale",
            "action": "re-measure setter"
          },
          {
            "symptom": "pump overheat",
            "cause": "filter clogged",
            "action": "clean filter; cool-down"
          }
        ],
        "or": [
          {
            "symptom": "parts shift",
            "cause": "low vacuum",
            "action": "add pods; tab larger"
          },
          {
            "symptom": "tool broke",
            "cause": "feed/collet",
            "action": "reduce feed; torque"
          },
          {
            "symptom": "steps curve",
            "cause": "tolerance loose",
            "action": "re-post finer"
          },
          {
            "symptom": "spindle overload",
            "cause": "dull/fast plunge",
            "action": "replace tool"
          },
          {
            "symptom": "wrong depth",
            "cause": "tool length stale",
            "action": "re-measure setter"
          },
          {
            "symptom": "pump overheat",
            "cause": "filter clogged",
            "action": "clean filter; cool-down"
          }
        ]
      },
      "emergency": {
        "en": [
          "Hit nearest E-stop; call supervisor",
          "Do not restart until area is safe and inspected",
          "Use fire extinguisher only if trained and fire is small"
        ],
        "hi": [
          "निकटतम E-stop दबाएँ; supervisor को call करें",
          "क्षेत्र safe और inspected होने तक restart न करें",
          "प्रशिक्षित हों और आग छोटी हो तभी extinguisher use करें"
        ],
        "kn": [
          "ಹತ್ತಿರದ E-stop; supervisor call",
          "ಪ್ರದೇಶ safe inspected ವರೆ restart ಬೇಡ",
          "trained ಆಗಿದ್ದರೆ small fire extinguisher use"
        ],
        "or": [
          "ନିକଟତମ E-stop; supervisor call",
          "ଅଞ୍ଚଳ safe inspected ପର୍ଯ୍ୟନ୍ତ restart ନୁହେଁ",
          "trained ଏବଂ small fire extinguisher use"
        ]
      },
      "signoff": {
        "en": "CNC router authorization confirmed.",
        "hi": "CNC router authorization confirm.",
        "kn": "CNC router authorization confirmed.",
        "or": "CNC router authorization confirmed."
      }
    }
  }
];

const AREAS = [
  {
    "id": "assembly",
    "title": {
      "en": "Assembly Area",
      "hi": "असेंबली क्षेत्र",
      "kn": "assembly ವಲಯ",
      "or": "assembly ଅଞ୍ଚଳ"
    },
    "photos": [
      {
        "path": "assets/areas/assembly.svg",
        "caption": {
          "en": "Assembly bay — carcass build station",
          "hi": "असेंबली बे — carcass बिल्ड स्टेशन",
          "kn": "Assembly bay — carcass build station",
          "or": "Assembly bay — carcass build station"
        },
        "callouts": []
      },
      {
        "path": "assets/areas/minifix-01-parts.svg",
        "caption": {
          "en": "3-part minifix set: (1) anchor housing, (2) connector bolt, (3) cam housing",
          "hi": "3-भाग minifix: (1) anchor housing, (2) connector bolt, (3) cam housing",
          "kn": "3-ಭಾಗ minifix: (1) anchor, (2) bolt, (3) cam housing",
          "or": "3-ଭାଗ minifix: (1) anchor, (2) bolt, (3) cam housing"
        },
        "callouts": [
          { "x": 18, "y": 42, "label": { "en": "Part 1 — Anchor", "hi": "भाग 1 — Anchor", "kn": "Part 1 — Anchor", "or": "Part 1 — Anchor" } },
          { "x": 52, "y": 62, "label": { "en": "Part 2 — Bolt", "hi": "भाग 2 — Bolt", "kn": "Part 2 — Bolt", "or": "Part 2 — Bolt" } },
          { "x": 58, "y": 58, "label": { "en": "Part 3 — Cam", "hi": "भाग 3 — Cam", "kn": "Part 3 — Cam", "or": "Part 3 — Cam" } }
        ]
      },
      {
        "path": "assets/areas/minifix-02-anchor.svg",
        "caption": {
          "en": "Step 1 — Press anchor flush into vertical panel edge bore (15 mm × 12.5 mm)",
          "hi": "चरण 1 — Anchor को vertical panel edge bore में flush दबाएँ",
          "kn": "Step 1 — Anchor ನ vertical panel edge bore ಗೆ flush press",
          "or": "Step 1 — Anchor vertical panel edge bore ରେ flush press"
        },
        "callouts": [{ "x": 42, "y": 48, "label": { "en": "Flange flush with edge", "hi": "Flange edge के साथ flush", "kn": "Flange edge flush", "or": "Flange edge flush" } }]
      },
      {
        "path": "assets/areas/minifix-03-cam-housing.svg",
        "caption": {
          "en": "Step 2 — Insert cam housing in horizontal panel; slot faces the joint",
          "hi": "चरण 2 — Horizontal panel में cam housing; slot joint की ओर",
          "kn": "Step 2 — Horizontal panel cam housing; slot joint face",
          "or": "Step 2 — Horizontal panel cam housing; slot joint ଆଡ଼"
        },
        "callouts": [{ "x": 38, "y": 68, "label": { "en": "Cam slot toward side panel", "hi": "Cam slot side panel की ओर", "kn": "Cam slot side panel side", "or": "Cam slot side panel side" } }]
      },
      {
        "path": "assets/areas/minifix-04-connect-lock.svg",
        "caption": {
          "en": "Step 3 — Insert bolt, square box, rotate cam 180° with 4 mm Allen key",
          "hi": "चरण 3 — Bolt डालें, box square करें, cam 180° घुमाएँ (4 mm Allen)",
          "kn": "Step 3 — Bolt insert, box square, cam 180° rotate (4 mm Allen)",
          "or": "Step 3 — Bolt insert, box square, cam 180° rotate (4 mm Allen)"
        },
        "callouts": [{ "x": 52, "y": 72, "label": { "en": "180° lock rotation", "hi": "180° lock rotation", "kn": "180° lock rotation", "or": "180° lock rotation" } }]
      },
      {
        "path": "assets/areas/minifix-05-carcass-sequence.svg",
        "caption": {
          "en": "Carcass build order — bottom + sides → top → back panel (minifix at every corner joint)",
          "hi": "Carcass build order — bottom + sides → top → back (हर corner joint पर minifix)",
          "kn": "Carcass build order — bottom + sides → top → back (prati corner minifix)",
          "or": "Carcass build order — bottom + sides → top → back (prati corner minifix)"
        },
        "callouts": []
      }
    ],
    "specs": {
      "Stations": "6 bays",
      "Minifix set": "3-part Ebco/Hettich 15 mm",
      "Anchor bore": "15 mm dia × 12.5 mm deep (vertical edge)",
      "Cam bore": "15 mm dia × 13 mm deep (horizontal panel)",
      "Lock tool": "4 mm Allen key — 180° rotation",
      "Torque driver": "1–4 Nm hinges",
      "Lift": "500 kg hoist"
    },
    "sections": {
      "purpose": {
        "en": "Assemble carcass boxes, attach backs, and prepare for hardware installation per traveler.",
        "hi": "carcass boxes assemble, backs attach, hardware prep per traveler.",
        "kn": "carcass assemble backs attach hardware prep.",
        "or": "carcass assemble backs attach hardware prep."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hearing protection",
          "No loose clothing/jewelry"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "श्रवण सुरक्षा",
          "ढीले कपड़े/गहने नहीं"
        ],
        "kn": [
          "ಸುರಕ್ಷತಾ shoes",
          "ಸುರಕ್ಷತಾ glasses",
          "ಶ್ರವಣ ಸುರಕ್ಷತೆ",
          "ಸಡಿಗಾದ ಬಟ್ಟೆ/ಆಭರಣ ಬೇಡ"
        ],
        "or": [
          "ସୁରକ୍ଷା shoes",
          "ସୁରକ୍ଷା glasses",
          "ଶ୍ରବଣ ସୁରକ୍ଷା",
          "ଢିଲା ପୋଷାକ/ଗହଣା ନୁହେଁ"
        ]
      },
      "safetyZones": {
        "en": [
          "Hoist zone — never stand under load",
          "Pneumatic nailer exclusion zone",
          "Sharp edge handling at panel stacks"
        ],
        "hi": [
          "hoist zone clear under load",
          "nailer exclusion zone",
          "sharp edge stacks"
        ],
        "kn": [
          "hoist zone clear",
          "nailer exclusion",
          "sharp edges"
        ],
        "or": [
          "hoist zone clear",
          "nailer exclusion",
          "sharp edges"
        ]
      },
      "startupChecklist": {
        "en": [
          "Verify correct panels staged by label",
          "Check air nailer pressure and oil",
          "Confirm clamp pads clean",
          "Review traveler sequence for job",
          "Torque drivers calibrated sticker current",
          "5S bay tidy"
        ],
        "hi": [
          "panels staged label",
          "nailer pressure/oil",
          "clamp pads clean",
          "traveler sequence review",
          "torque cal sticker",
          "5S tidy"
        ],
        "kn": [
          "panels staged",
          "nailer pressure",
          "clamp pads",
          "traveler review",
          "torque cal",
          "5S tidy"
        ],
        "or": [
          "panels staged",
          "nailer pressure",
          "clamp pads",
          "traveler review",
          "torque cal",
          "5S tidy"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Complete in-progress box if safe",
          "Release clamps; store fixtures",
          "Sweep chips and hardware drops",
          "Return unused panels to rack",
          "Log partial jobs on traveler"
        ],
        "hi": [
          "in-progress box complete",
          "clamps release fixtures store",
          "sweep chips drops",
          "panels return rack",
          "partial jobs log"
        ],
        "kn": [
          "box complete",
          "clamps release",
          "sweep",
          "panels return",
          "partial log"
        ],
        "or": [
          "box complete",
          "clamps release",
          "square",
          "panels return",
          "partial log"
        ]
      },
      "dailyInspection": {
        "en": [
          "Inspect dowels and cam holes clean",
          "Check square on last assembled box",
          "Verify glue bottle lot not expired",
          "Confirm adequate lighting at station"
        ],
        "hi": [
          "dowels cam holes clean",
          "square last box check",
          "glue lot not expired",
          "lighting adequate"
        ],
        "kn": [
          "dowels cam clean",
          "square check",
          "glue lot",
          "lighting adequate"
        ],
        "or": [
          "dowels cam clean",
          "square check",
          "glue lot",
          "lighting adequate"
        ]
      },
      "operationSteps": {
        "en": [
          "Stage panels per traveler sequence",
          "Dry-fit confirm grain direction visible",
          "Apply edge-seal on exposed carcass edges if spec",
          "Insert dowels/cams per drawing",
          "Clamp square using diagonal measure",
          "Pin nail back panel per pattern",
          "Check internal dimensions vs cutlist",
          "Move to hardware queue; scan bay complete"
        ],
        "hi": [
          "panels stage traveler",
          "dry-fit grain direction",
          "edge-seal if spec",
          "dowels/cams insert",
          "clamp square diagonal",
          "back nail pattern",
          "internal dims cutlist",
          "hardware queue scan complete"
        ],
        "kn": [
          "panels stage",
          "dry-fit grain",
          "edge-seal spec",
          "dowels cams",
          "clamp square",
          "back nail",
          "dims cutlist",
          "hardware queue scan"
        ],
        "or": [
          "panels stage",
          "dry-fit grain",
          "edge-seal spec",
          "dowels cams",
          "clamp square",
          "back nail",
          "dims cutlist",
          "hardware queue scan"
        ]
      },
      "commonMistakes": {
        "en": [
          "Force misfit panels with hammer",
          "Skip square check on large boxes",
          "Mix job parts on same cart",
          "Leave clamps overnight under tension"
        ],
        "hi": [
          "hammer misfit force",
          "skip square large boxes",
          "mix job carts",
          "clamps overnight tension"
        ],
        "kn": [
          "hammer force misfit",
          "skip square",
          "mix jobs cart",
          "clamps overnight"
        ],
        "or": [
          "hammer force misfit",
          "skip square",
          "mix jobs cart",
          "clamps overnight"
        ]
      },
      "correctPractice": {
        "en": [
          "Reject out-of-spec panels to QC",
          "Square every box before nail",
          "One job per cart color tag",
          "Release clamps end of shift"
        ],
        "hi": [
          "reject out-of-spec QC",
          "square every box",
          "one job per cart tag",
          "release clamps end shift"
        ],
        "kn": [
          "reject QC",
          "square every box",
          "one job cart",
          "release clamps"
        ],
        "or": [
          "reject QC",
          "square every box",
          "one job cart",
          "release clamps"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "Diagonal measure ±1 mm on carcass",
          "Back flush no proud edges",
          "No split dowel holes",
          "Traveler step signed"
        ],
        "hi": [
          "diagonal ±1 mm",
          "back flush",
          "no split dowels",
          "traveler signed"
        ],
        "kn": [
          "diagonal ±1 mm",
          "back flush",
          "no split dowels",
          "traveler signed"
        ],
        "or": [
          "diagonal ±1 mm",
          "back flush",
          "no split dowels",
          "traveler signed"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "Box out of square",
            "cause": "Clamps uneven or panel swapped",
            "action": "Re-square; verify panel labels"
          },
          {
            "symptom": "Back panel gap",
            "cause": "Wrong groove depth from supplier",
            "action": "Fill per spec or reject panel"
          },
          {
            "symptom": "Split at cam hole",
            "cause": "Misaligned boring",
            "action": "Return to boring station with tag"
          },
          {
            "symptom": "Glue squeeze visible",
            "cause": "Too much PVA",
            "action": "Wipe; reduce bead size"
          },
          {
            "symptom": "Hoist alarm",
            "cause": "Overload or uneven sling",
            "action": "Reduce load; re-rig evenly"
          },
          {
            "symptom": "Missing hardware on traveler",
            "cause": "Skipped scan step",
            "action": "Scan bay complete before move"
          }
        ],
        "hi": [
          {
            "symptom": "out of square",
            "cause": "clamps uneven/panel swap",
            "action": "re-square; verify labels"
          },
          {
            "symptom": "back gap",
            "cause": "wrong groove depth",
            "action": "fill spec or reject"
          },
          {
            "symptom": "split cam hole",
            "cause": "misaligned boring",
            "action": "return boring tag"
          },
          {
            "symptom": "glue squeeze",
            "cause": "too much PVA",
            "action": "wipe; reduce bead"
          },
          {
            "symptom": "hoist alarm",
            "cause": "overload/uneven sling",
            "action": "reduce load; re-rig"
          },
          {
            "symptom": "missing hardware",
            "cause": "skipped scan",
            "action": "scan before move"
          }
        ],
        "kn": [
          {
            "symptom": "out of square",
            "cause": "clamps uneven",
            "action": "re-square verify"
          },
          {
            "symptom": "back gap",
            "cause": "wrong groove",
            "action": "fill or reject"
          },
          {
            "symptom": "split cam hole",
            "cause": "misaligned boring",
            "action": "return boring"
          },
          {
            "symptom": "glue squeeze",
            "cause": "too much PVA",
            "action": "wipe reduce"
          },
          {
            "symptom": "hoist alarm",
            "cause": "overload",
            "action": "reduce load re-rig"
          },
          {
            "symptom": "missing hardware",
            "cause": "skipped scan",
            "action": "scan before move"
          }
        ],
        "or": [
          {
            "symptom": "out of square",
            "cause": "clamps uneven",
            "action": "re-square verify"
          },
          {
            "symptom": "back gap",
            "cause": "wrong groove",
            "action": "fill or reject"
          },
          {
            "symptom": "split cam hole",
            "cause": "misaligned boring",
            "action": "return boring"
          },
          {
            "symptom": "glue squeeze",
            "cause": "too much PVA",
            "action": "wipe reduce"
          },
          {
            "symptom": "hoist alarm",
            "cause": "overload",
            "action": "reduce load re-rig"
          },
          {
            "symptom": "missing hardware",
            "cause": "skipped scan",
            "action": "scan before move"
          }
        ]
      },
      "emergency": {
        "en": [
          "Hit nearest E-stop; call supervisor",
          "Do not restart until area is safe and inspected",
          "Use fire extinguisher only if trained and fire is small"
        ],
        "hi": [
          "निकटतम E-stop दबाएँ; supervisor को call करें",
          "क्षेत्र safe और inspected होने तक restart न करें",
          "प्रशिक्षित हों और आग छोटी हो तभी extinguisher use करें"
        ],
        "kn": [
          "ಹತ್ತಿರದ E-stop; supervisor call",
          "ಪ್ರದೇಶ safe inspected ವರೆ restart ಬೇಡ",
          "trained ಆಗಿದ್ದರೆ small fire extinguisher use"
        ],
        "or": [
          "ନିକଟତମ E-stop; supervisor call",
          "ଅଞ୍ଚଳ safe inspected ପର୍ଯ୍ୟନ୍ତ restart ନୁହେଁ",
          "trained ଏବଂ small fire extinguisher use"
        ]
      },
      "signoff": {
        "en": "Assembly area authorization confirmed.",
        "hi": "Assembly authorization confirm.",
        "kn": "Assembly authorization confirmed.",
        "or": "Assembly authorization confirmed."
      }
    }
  },
  {
    "id": "packing",
    "title": {
      "en": "Packing Area",
      "hi": "पैकिंग क्षेत्र",
      "kn": "packing ವಲಯ",
      "or": "packing ଅଞ୍ଚଳ"
    },
    "photos": [
      {
        "path": "assets/areas/packing.svg",
        "caption": {
          "en": "Protect, wrap, and crate finished modules",
          "hi": "protect wrap crate modules",
          "kn": "protect wrap crate modules",
          "or": "protect wrap crate modules"
        },
        "callouts": []
      }
    ],
    "specs": {
      "Wrap": "Stretch + bubble",
      "Crate": "Plywood export",
      "Max skid": "1200 kg",
      "Label": "QR + fragile stickers"
    },
    "sections": {
      "purpose": {
        "en": "Protect finished modules for transport — wrap, corner guard, crate, and label for dispatch.",
        "hi": "transport के लिए modules protect — wrap, corner guard, crate, label.",
        "kn": "transport modules protect wrap corner crate label.",
        "or": "transport modules protect wrap corner crate label."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hearing protection",
          "No loose clothing/jewelry"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "श्रवण सुरक्षा",
          "ढीले कपड़े/गहने नहीं"
        ],
        "kn": [
          "ಸುರಕ್ಷತಾ shoes",
          "ಸುರಕ್ಷತಾ glasses",
          "ಶ್ರವಣ ಸುರಕ್ಷತೆ",
          "ಸಡಿಗಾದ ಬಟ್ಟೆ/ಆಭರಣ ಬೇಡ"
        ],
        "or": [
          "ସୁରକ୍ଷା shoes",
          "ସୁରକ୍ଷା glasses",
          "ଶ୍ରବଣ ସୁରକ୍ଷା",
          "ଢିଲା ପୋଷାକ/ଗହଣା ନୁହେଁ"
        ]
      },
      "safetyZones": {
        "en": [
          "Strapping tension zone — keep clear",
          "Stretch wrap cutter blade storage",
          "Forklift approach lane marked"
        ],
        "hi": [
          "strapping zone clear",
          "wrap cutter storage",
          "forklift lane marked"
        ],
        "kn": [
          "strapping zone clear",
          "cutter storage",
          "forklift lane"
        ],
        "or": [
          "strapping zone clear",
          "cutter storage",
          "forklift lane"
        ]
      },
      "startupChecklist": {
        "en": [
          "Verify packing list vs modules staged",
          "Check wrap roll and corner guard stock",
          "Confirm crate nails/staples adequate",
          "Test scale calibration sticker",
          "Inspect foam inserts for job spec",
          "Photo station camera functional"
        ],
        "hi": [
          "packing list vs modules",
          "wrap/corner stock",
          "crate fasteners adequate",
          "scale cal sticker",
          "foam inserts spec",
          "photo station OK"
        ],
        "kn": [
          "packing list modules",
          "wrap corner stock",
          "crate fasteners",
          "scale cal",
          "foam inserts",
          "photo OK"
        ],
        "or": [
          "packing list modules",
          "wrap corner stock",
          "crate fasteners",
          "scale cal",
          "foam inserts",
          "photo OK"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Complete open crate before break",
          "Sweep packing debris",
          "Return unused guards to bin",
          "Log crates built on dispatch manifest"
        ],
        "hi": [
          "open crate complete",
          "sweep debris",
          "guards return bin",
          "crates manifest log"
        ],
        "kn": [
          "crate complete",
          "sweep debris",
          "guards return",
          "manifest log"
        ],
        "or": [
          "crate complete",
          "sweep debris",
          "guards return",
          "manifest log"
        ]
      },
      "dailyInspection": {
        "en": [
          "Check moisture indicator cards in export packs",
          "Verify fragile stickers applied",
          "Confirm no loose hardware in crate",
          "Scale spot-check weight vs estimate"
        ],
        "hi": [
          "moisture cards export",
          "fragile stickers applied",
          "no loose hardware crate",
          "scale weight spot-check"
        ],
        "kn": [
          "moisture cards",
          "fragile stickers",
          "no loose hardware",
          "scale spot-check"
        ],
        "or": [
          "moisture cards",
          "fragile stickers",
          "no loose hardware",
          "scale spot-check"
        ]
      },
      "operationSteps": {
        "en": [
          "Match module ID to packing list line",
          "Install corner guards on all exposed edges",
          "Bubble wrap faces; stretch wrap structural",
          "Build crate per export or domestic spec",
          "Add silica gel if sea freight spec",
          "Affix QR and fragile labels visible",
          "Capture photo set — 4 angles minimum",
          "Weigh crate; record on manifest; stage in dispatch lane"
        ],
        "hi": [
          "module ID packing list",
          "corner guards all edges",
          "bubble stretch wrap",
          "crate export/domestic spec",
          "silica gel sea freight",
          "QR fragile labels",
          "photo 4 angles",
          "weigh manifest dispatch lane"
        ],
        "kn": [
          "module ID list",
          "corner guards",
          "bubble stretch wrap",
          "crate spec",
          "silica gel if sea",
          "QR fragile labels",
          "photo 4 angles",
          "weigh manifest lane"
        ],
        "or": [
          "module ID list",
          "corner guards",
          "bubble stretch wrap",
          "crate spec",
          "silica gel if sea",
          "QR fragile labels",
          "photo 4 angles",
          "weigh manifest lane"
        ]
      },
      "commonMistakes": {
        "en": [
          "Ship without photo documentation",
          "Under-wrap sharp laminate corners",
          "Mix domestic and export crate specs",
          "Exceed skid weight limit"
        ],
        "hi": [
          "ship no photo",
          "under-wrap sharp corners",
          "mix crate specs",
          "exceed skid weight"
        ],
        "kn": [
          "ship no photo",
          "under-wrap corners",
          "mix crate specs",
          "exceed weight"
        ],
        "or": [
          "ship no photo",
          "under-wrap corners",
          "mix crate specs",
          "exceed weight"
        ]
      },
      "correctPractice": {
        "en": [
          "Photo set mandatory per crate",
          "Double wrap high-gloss faces",
          "Spec sheet on traveler for crate type",
          "Weigh every crate before release"
        ],
        "hi": [
          "photo mandatory",
          "double wrap gloss",
          "traveler crate spec",
          "weigh every crate"
        ],
        "kn": [
          "photo mandatory",
          "double wrap gloss",
          "traveler spec",
          "weigh every crate"
        ],
        "or": [
          "photo mandatory",
          "double wrap gloss",
          "traveler spec",
          "weigh every crate"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "No edge crush >2 mm on corners",
          "Labels scannable at 1 m",
          "Weight within ±3% of estimate",
          "Photos uploaded to job folder"
        ],
        "hi": [
          "edge crush ≤2 mm",
          "labels scannable 1 m",
          "weight ±3% estimate",
          "photos uploaded folder"
        ],
        "kn": [
          "edge crush ≤2 mm",
          "labels scannable",
          "weight ±3%",
          "photos uploaded"
        ],
        "or": [
          "edge crush ≤2 mm",
          "labels scannable",
          "weight ±3%",
          "photos uploaded"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "Corner crush in transit test",
            "cause": "Insufficient corner guards",
            "action": "Add HDPE guards; double stack rule"
          },
          {
            "symptom": "Condensation in crate",
            "cause": "Missing desiccant export",
            "action": "Add silica per export spec"
          },
          {
            "symptom": "Label unreadable",
            "cause": "Applied over stretch film wrinkle",
            "action": "Smooth surface; reprint label"
          },
          {
            "symptom": "Weight over limit",
            "cause": "Extra hardware left inside",
            "action": "Remove loose items; re-weigh"
          },
          {
            "symptom": "Photo reject from QC",
            "cause": "Missing angle or blur",
            "action": "Retake full 4-angle set"
          },
          {
            "symptom": "Strap cut injury",
            "cause": "Cutting toward body",
            "action": "Cut away; use sheaths storage"
          }
        ],
        "hi": [
          {
            "symptom": "corner crush",
            "cause": "insufficient guards",
            "action": "HDPE guards; double stack"
          },
          {
            "symptom": "condensation",
            "cause": "missing desiccant",
            "action": "silica per spec"
          },
          {
            "symptom": "label unreadable",
            "cause": "film wrinkle",
            "action": "smooth surface; reprint"
          },
          {
            "symptom": "weight over limit",
            "cause": "hardware inside",
            "action": "remove items; re-weigh"
          },
          {
            "symptom": "photo reject",
            "cause": "missing angle/blur",
            "action": "retake 4 angles"
          },
          {
            "symptom": "strap cut injury",
            "cause": "cut toward body",
            "action": "cut away; sheaths"
          }
        ],
        "kn": [
          {
            "symptom": "corner crush",
            "cause": "insufficient guards",
            "action": "HDPE guards"
          },
          {
            "symptom": "condensation",
            "cause": "missing desiccant",
            "action": "silica spec"
          },
          {
            "symptom": "label unreadable",
            "cause": "film wrinkle",
            "action": "reprint label"
          },
          {
            "symptom": "weight over",
            "cause": "hardware inside",
            "action": "remove re-weigh"
          },
          {
            "symptom": "photo reject",
            "cause": "missing angle",
            "action": "retake 4 angles"
          },
          {
            "symptom": "strap cut",
            "cause": "cut toward body",
            "action": "cut away"
          }
        ],
        "or": [
          {
            "symptom": "corner crush",
            "cause": "insufficient guards",
            "action": "HDPE guards"
          },
          {
            "symptom": "condensation",
            "cause": "missing desiccant",
            "action": "silica spec"
          },
          {
            "symptom": "label unreadable",
            "cause": "film wrinkle",
            "action": "reprint label"
          },
          {
            "symptom": "weight over",
            "cause": "hardware inside",
            "action": "remove re-weigh"
          },
          {
            "symptom": "photo reject",
            "cause": "missing angle",
            "action": "retake 4 angles"
          },
          {
            "symptom": "strap cut",
            "cause": "cut toward body",
            "action": "cut away"
          }
        ]
      },
      "emergency": {
        "en": [
          "Hit nearest E-stop; call supervisor",
          "Do not restart until area is safe and inspected",
          "Use fire extinguisher only if trained and fire is small"
        ],
        "hi": [
          "निकटतम E-stop दबाएँ; supervisor को call करें",
          "क्षेत्र safe और inspected होने तक restart न करें",
          "प्रशिक्षित हों और आग छोटी हो तभी extinguisher use करें"
        ],
        "kn": [
          "ಹತ್ತಿರದ E-stop; supervisor call",
          "ಪ್ರದೇಶ safe inspected ವರೆ restart ಬೇಡ",
          "trained ಆಗಿದ್ದರೆ small fire extinguisher use"
        ],
        "or": [
          "ନିକଟତମ E-stop; supervisor call",
          "ଅଞ୍ଚଳ safe inspected ପର୍ଯ୍ୟନ୍ତ restart ନୁହେଁ",
          "trained ଏବଂ small fire extinguisher use"
        ]
      },
      "signoff": {
        "en": "Packing area authorization confirmed.",
        "hi": "Packing authorization confirm.",
        "kn": "Packing authorization confirmed.",
        "or": "Packing authorization confirmed."
      }
    }
  },
  {
    "id": "dispatch",
    "title": {
      "en": "Dispatch & Loading Bay",
      "hi": "डिस्पैच और loading bay",
      "kn": "dispatch loading bay",
      "or": "dispatch loading bay"
    },
    "photos": [
      {
        "path": "assets/areas/dispatch.svg",
        "caption": {
          "en": "Outbound staging and vehicle loading",
          "hi": "outbound staging vehicle loading",
          "kn": "outbound staging vehicle loading",
          "or": "outbound staging vehicle loading"
        },
        "callouts": []
      }
    ],
    "specs": {
      "Doors": "2 × 4 m",
      "Staging lanes": "4",
      "Forklift": "2.5 t electric",
      "Scan": "Handheld QR"
    },
    "sections": {
      "purpose": {
        "en": "Stage crated jobs, verify manifest, and load vehicles per route plan without damage.",
        "hi": "crated jobs stage, manifest verify, route plan load without damage.",
        "kn": "crated jobs stage manifest verify route load.",
        "or": "crated jobs stage manifest verify route load."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hi-vis vest mandatory",
          "Hearing protection near trucks"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "hi-vis vest अनिवार्य",
          "trucks के पास hearing protection"
        ],
        "kn": [
          "safety shoes",
          "safety glasses",
          "hi-vis vest mandatory",
          "hearing protection near trucks"
        ],
        "or": [
          "safety shoes",
          "safety glasses",
          "hi-vis vest mandatory",
          "hearing protection near trucks"
        ]
      },
      "safetyZones": {
        "en": [
          "Forklift travel path — pedestrians yield",
          "Truck bay edge fall hazard",
          "Overhead door pinch points"
        ],
        "hi": [
          "forklift path yield",
          "truck bay edge hazard",
          "door pinch points"
        ],
        "kn": [
          "forklift path",
          "truck bay edge",
          "door pinch"
        ],
        "or": [
          "forklift path",
          "truck bay edge",
          "door pinch"
        ]
      },
      "startupChecklist": {
        "en": [
          "Verify dispatch manifest for day",
          "Check forklift pre-op complete",
          "Confirm loading sequence by stop order",
          "Inspect straps and blankets available",
          "Gate lane markers visible",
          "Radio charged for driver coordination"
        ],
        "hi": [
          "manifest day verify",
          "forklift pre-op",
          "loading sequence stop order",
          "straps blankets available",
          "lane markers visible",
          "radio charged"
        ],
        "kn": [
          "manifest verify",
          "forklift pre-op",
          "loading sequence",
          "straps blankets",
          "lane markers",
          "radio charged"
        ],
        "or": [
          "manifest verify",
          "forklift pre-op",
          "loading sequence",
          "straps blankets",
          "lane markers",
          "radio charged"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Close overhead doors if rain risk",
          "Sweep bay of strap debris",
          "Park forklift in charge bay",
          "Lock dispatch office"
        ],
        "hi": [
          "doors close rain",
          "sweep strap debris",
          "forklift charge bay",
          "lock office"
        ],
        "kn": [
          "doors close rain",
          "sweep debris",
          "forklift charge",
          "lock office"
        ],
        "or": [
          "doors close rain",
          "sweep debris",
          "forklift charge",
          "lock office"
        ]
      },
      "dailyInspection": {
        "en": [
          "Walk staging lanes — confirm crate IDs match manifest",
          "Check no crates past dwell time limit",
          "Verify truck bay clear of obstacles",
          "Confirm fire exit routes unobstructed"
        ],
        "hi": [
          "walk lanes crate IDs manifest",
          "no crates past dwell limit",
          "truck bay clear",
          "fire exits unobstructed"
        ],
        "kn": [
          "walk lanes IDs manifest",
          "dwell time OK",
          "truck bay clear",
          "fire exits clear"
        ],
        "or": [
          "walk lanes IDs manifest",
          "dwell time OK",
          "truck bay clear",
          "fire exits clear"
        ]
      },
      "operationSteps": {
        "en": [
          "Scan crate QR into dispatch system",
          "Verify vehicle registration vs manifest",
          "Load heaviest crates low and forward",
          "Use blankets between glossy faces",
          "Strap per load plan — min 4 straps export",
          "Driver walk-around with photos",
          "Capture BOL signature and timestamp",
          "Update status to shipped in ERP"
        ],
        "hi": [
          "crate QR scan dispatch",
          "vehicle reg manifest verify",
          "heavy crates low forward",
          "blankets glossy faces",
          "strap load plan 4 export",
          "driver walk-around photos",
          "BOL signature timestamp",
          "ERP status shipped"
        ],
        "kn": [
          "crate QR scan",
          "vehicle reg verify",
          "heavy low forward",
          "blankets glossy",
          "strap 4 export",
          "driver photos",
          "BOL signature",
          "ERP shipped"
        ],
        "or": [
          "crate QR scan",
          "vehicle reg verify",
          "heavy low forward",
          "blankets glossy",
          "strap 4 export",
          "driver photos",
          "BOL signature",
          "ERP shipped"
        ]
      },
      "commonMistakes": {
        "en": [
          "Load without scan — breaks traceability",
          "Stack crates above height mark on truck",
          "Allow untrained visitor on bay during load",
          "Skip photo on damage dispute-prone jobs"
        ],
        "hi": [
          "load no scan",
          "stack above height mark",
          "untrained visitor bay",
          "skip photo damage jobs"
        ],
        "kn": [
          "load no scan",
          "stack above mark",
          "visitor bay",
          "skip photo"
        ],
        "or": [
          "load no scan",
          "stack above mark",
          "visitor bay",
          "skip photo"
        ]
      },
      "correctPractice": {
        "en": [
          "Scan every crate before load",
          "Respect max stack height stickers",
          "Escort visitors at bay edge only",
          "Photo any pre-existing truck damage"
        ],
        "hi": [
          "scan every crate",
          "max stack height",
          "visitors bay edge escort",
          "photo truck damage"
        ],
        "kn": [
          "scan every crate",
          "max stack height",
          "visitors escort",
          "photo truck damage"
        ],
        "or": [
          "scan every crate",
          "max stack height",
          "visitors escort",
          "photo truck damage"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "100% manifest scan match",
          "Zero unstrapped crates depart",
          "Photos on file for export loads",
          "ERP shipped within 30 min of departure"
        ],
        "hi": [
          "100% scan match",
          "zero unstrapped depart",
          "photos export loads",
          "ERP shipped 30 min"
        ],
        "kn": [
          "100% scan match",
          "zero unstrapped",
          "photos export",
          "ERP 30 min"
        ],
        "or": [
          "100% scan match",
          "zero unstrapped",
          "photos export",
          "ERP 30 min"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "Crate ID not in system",
            "cause": "Skipped scan at packing",
            "action": "Return to packing; re-scan"
          },
          {
            "symptom": "Forklift mast alarm",
            "cause": "Overweight pallet",
            "action": "Split load; re-weigh crates"
          },
          {
            "symptom": "Strap snapped in transit test",
            "cause": "Underrated strap or sharp edge",
            "action": "Edge protectors; upgrade strap rating"
          },
          {
            "symptom": "Wrong truck loaded",
            "cause": "Similar registration plate",
            "action": "Verify driver ID and manifest line 1"
          },
          {
            "symptom": "Rain damage on load",
            "cause": "Doors left open",
            "action": "Close doors; use rain hood on forklift mast"
          },
          {
            "symptom": "ERP sync failed",
            "cause": "Offline handheld",
            "action": "Sync before release; paper backup with supervisor sign"
          }
        ],
        "hi": [
          {
            "symptom": "crate ID missing",
            "cause": "skipped packing scan",
            "action": "return packing re-scan"
          },
          {
            "symptom": "mast alarm",
            "cause": "overweight pallet",
            "action": "split load re-weigh"
          },
          {
            "symptom": "strap snapped",
            "cause": "underrated/ sharp edge",
            "action": "edge protectors; upgrade strap"
          },
          {
            "symptom": "wrong truck",
            "cause": "similar plate",
            "action": "verify driver ID manifest"
          },
          {
            "symptom": "rain damage",
            "cause": "doors open",
            "action": "close doors; rain hood"
          },
          {
            "symptom": "ERP sync failed",
            "cause": "offline handheld",
            "action": "sync before release; paper backup"
          }
        ],
        "kn": [
          {
            "symptom": "crate ID missing",
            "cause": "skipped scan",
            "action": "return packing"
          },
          {
            "symptom": "mast alarm",
            "cause": "overweight",
            "action": "split re-weigh"
          },
          {
            "symptom": "strap snapped",
            "cause": "underrated edge",
            "action": "edge protectors upgrade"
          },
          {
            "symptom": "wrong truck",
            "cause": "similar plate",
            "action": "verify driver manifest"
          },
          {
            "symptom": "rain damage",
            "cause": "doors open",
            "action": "close doors hood"
          },
          {
            "symptom": "ERP sync failed",
            "cause": "offline handheld",
            "action": "sync before release"
          }
        ],
        "or": [
          {
            "symptom": "crate ID missing",
            "cause": "skipped scan",
            "action": "return packing"
          },
          {
            "symptom": "mast alarm",
            "cause": "overweight",
            "action": "split re-weigh"
          },
          {
            "symptom": "strap snapped",
            "cause": "underrated edge",
            "action": "edge protectors upgrade"
          },
          {
            "symptom": "wrong truck",
            "cause": "similar plate",
            "action": "verify driver manifest"
          },
          {
            "symptom": "rain damage",
            "cause": "doors open",
            "action": "close doors hood"
          },
          {
            "symptom": "ERP sync failed",
            "cause": "offline handheld",
            "action": "sync before release"
          }
        ]
      },
      "emergency": {
        "en": [
          "Hit nearest E-stop; call supervisor",
          "Do not restart until area is safe and inspected",
          "Use fire extinguisher only if trained and fire is small"
        ],
        "hi": [
          "निकटतम E-stop दबाएँ; supervisor को call करें",
          "क्षेत्र safe और inspected होने तक restart न करें",
          "प्रशिक्षित हों और आग छोटी हो तभी extinguisher use करें"
        ],
        "kn": [
          "ಹತ್ತಿರದ E-stop; supervisor call",
          "ಪ್ರದೇಶ safe inspected ವರೆ restart ಬೇಡ",
          "trained ಆಗಿದ್ದರೆ small fire extinguisher use"
        ],
        "or": [
          "ନିକଟତମ E-stop; supervisor call",
          "ଅଞ୍ଚଳ safe inspected ପର୍ଯ୍ୟନ୍ତ restart ନୁହେଁ",
          "trained ଏବଂ small fire extinguisher use"
        ]
      },
      "signoff": {
        "en": "Dispatch bay authorization confirmed.",
        "hi": "Dispatch authorization confirm.",
        "kn": "Dispatch authorization confirmed.",
        "or": "Dispatch authorization confirmed."
      }
    }
  },
  {
    "id": "hardware-store",
    "title": {
      "en": "Hardware Store",
      "hi": "हार्डवेयर store",
      "kn": "hardware store",
      "or": "hardware store"
    },
    "photos": [
      {
        "path": "assets/areas/hardware-store.svg",
        "caption": {
          "en": "Hinges, slides, fittings issue counter",
          "hi": "hinges slides fittings counter",
          "kn": "hinges slides fittings counter",
          "or": "hinges slides fittings counter"
        },
        "callouts": []
      }
    ],
    "specs": {
      "SKUs": "~850 active",
      "Issue method": "Scan pick list",
      "Min/max": "System replenishment",
      "Access": "Assembly + maintenance"
    },
    "sections": {
      "purpose": {
        "en": "Issue hardware kits to assembly per pick list; receive and bin incoming stock with barcode control.",
        "hi": "pick list per hardware kits issue; incoming stock barcode bin.",
        "kn": "pick list hardware kits issue incoming barcode bin.",
        "or": "pick list hardware kits issue incoming barcode bin."
      },
      "ppe": {
        "en": [
          "Safety shoes",
          "Safety glasses",
          "Hearing protection",
          "No loose clothing/jewelry"
        ],
        "hi": [
          "सुरक्षा जूते",
          "सुरक्षा चश्मा",
          "श्रवण सुरक्षा",
          "ढीले कपड़े/गहने नहीं"
        ],
        "kn": [
          "ಸುರಕ್ಷತಾ shoes",
          "ಸುರಕ್ಷತಾ glasses",
          "ಶ್ರವಣ ಸುರಕ್ಷತೆ",
          "ಸಡಿಗಾದ ಬಟ್ಟೆ/ಆಭರಣ ಬೇಡ"
        ],
        "or": [
          "ସୁରକ୍ଷା shoes",
          "ସୁରକ୍ଷା glasses",
          "ଶ୍ରବଣ ସୁରକ୍ଷା",
          "ଢିଲା ପୋଷାକ/ଗହଣା ନୁହେଁ"
        ]
      },
      "safetyZones": {
        "en": [
          "Ladder zone when accessing high bins",
          "Box cutter blade policy — retract when not cutting",
          "No aisle blocking with pallets"
        ],
        "hi": [
          "ladder zone high bins",
          "box cutter retract policy",
          "no aisle blocking pallets"
        ],
        "kn": [
          "ladder zone",
          "box cutter retract",
          "no aisle blocking"
        ],
        "or": [
          "ladder zone",
          "box cutter retract",
          "no aisle blocking"
        ]
      },
      "startupChecklist": {
        "en": [
          "Verify pick list against job traveler ID",
          "Check scale zero before count issue",
          "Confirm bin labels match system location",
          "Inspect high-traffic bins for mix-ups",
          "Log temperature if glue/adhesive stored",
          "Clean issue counter"
        ],
        "hi": [
          "pick list traveler ID",
          "scale zero before count",
          "bin labels location match",
          "high-traffic bins inspect",
          "temperature glue log",
          "clean counter"
        ],
        "kn": [
          "pick list traveler ID",
          "scale zero",
          "bin labels match",
          "bins inspect",
          "temperature log",
          "clean counter"
        ],
        "or": [
          "pick list traveler ID",
          "scale zero",
          "bin labels match",
          "bins inspect",
          "temperature log",
          "clean counter"
        ]
      },
      "shutdownChecklist": {
        "en": [
          "Return unused kits to correct bins",
          "Close open boxes; seal with tape",
          "Sweep floor fasteners",
          "Lock cage for high-value SKUs"
        ],
        "hi": [
          "unused kits return bins",
          "close open boxes seal",
          "sweep fasteners",
          "lock high-value cage"
        ],
        "kn": [
          "unused kits return",
          "close boxes seal",
          "sweep fasteners",
          "lock cage"
        ],
        "or": [
          "unused kits return",
          "close boxes seal",
          "sweep fasteners",
          "lock cage"
        ]
      },
      "dailyInspection": {
        "en": [
          "Cycle-count bin spot check per schedule",
          "Verify no expired adhesive on shelf",
          "Check FIFO rotation on slides/hinges",
          "Confirm fire extinguisher at aisle end"
        ],
        "hi": [
          "cycle-count spot check",
          "no expired adhesive",
          "FIFO slides hinges",
          "extinguisher aisle end"
        ],
        "kn": [
          "cycle-count spot",
          "no expired adhesive",
          "FIFO rotation",
          "extinguisher aisle"
        ],
        "or": [
          "cycle-count spot",
          "no expired adhesive",
          "FIFO rotation",
          "extinguisher aisle"
        ]
      },
      "operationSteps": {
        "en": [
          "Scan pick list barcode at counter",
          "Pull bins in walk sequence — minimize travel",
          "Count hardware vs pick qty; use scale for bulk screws",
          "Bag kit with job label; staple to traveler",
          "Scan issue transaction to deduct inventory",
          "Stage kit in labeled tote for assembly bay",
          "Flag shortages to purchasing same day",
          "File signed pick list in job folder"
        ],
        "hi": [
          "pick list scan counter",
          "bins walk sequence",
          "count vs pick qty scale screws",
          "bag kit job label traveler",
          "scan issue deduct inventory",
          "stage kit assembly bay tote",
          "shortages purchasing flag",
          "signed pick list file"
        ],
        "kn": [
          "pick list scan",
          "bins walk sequence",
          "count pick qty scale",
          "bag kit label traveler",
          "scan issue deduct",
          "stage kit bay tote",
          "shortages flag purchasing",
          "pick list file"
        ],
        "or": [
          "pick list scan",
          "bins walk sequence",
          "count pick qty scale",
          "bag kit label traveler",
          "scan issue deduct",
          "stage kit bay tote",
          "shortages flag purchasing",
          "pick list file"
        ]
      },
      "commonMistakes": {
        "en": [
          "Issue without scan — inventory drift",
          "Mix SKUs in same bin",
          "Ignore partial box FIFO",
          "Leave cage unlocked unattended"
        ],
        "hi": [
          "issue no scan",
          "mix SKUs bin",
          "ignore FIFO partial box",
          "cage unlocked unattended"
        ],
        "kn": [
          "issue no scan",
          "mix SKUs bin",
          "ignore FIFO",
          "cage unlocked"
        ],
        "or": [
          "issue no scan",
          "mix SKUs bin",
          "ignore FIFO",
          "cage unlocked"
        ]
      },
      "correctPractice": {
        "en": [
          "Scan every issue and return",
          "One SKU per bin location",
          "FIFO partial boxes forward",
          "Cage locked when unattended"
        ],
        "hi": [
          "scan every issue return",
          "one SKU per bin",
          "FIFO partial forward",
          "cage locked unattended"
        ],
        "kn": [
          "scan every issue",
          "one SKU bin",
          "FIFO forward",
          "cage locked"
        ],
        "or": [
          "scan every issue",
          "one SKU bin",
          "FIFO forward",
          "cage locked"
        ]
      },
      "qualityCheckpoints": {
        "en": [
          "Pick accuracy 99.5% weekly",
          "Zero wrong hinge crank on issue",
          "Kit label matches traveler ID",
          "Shortages logged within 4 hours"
        ],
        "hi": [
          "pick accuracy 99.5%",
          "zero wrong hinge crank",
          "kit label traveler ID",
          "shortages logged 4 h"
        ],
        "kn": [
          "pick accuracy 99.5%",
          "zero wrong crank",
          "kit label traveler",
          "shortages 4 h"
        ],
        "or": [
          "pick accuracy 99.5%",
          "zero wrong crank",
          "kit label traveler",
          "shortages 4 h"
        ]
      },
      "troubleshooting": {
        "en": [
          {
            "symptom": "SKU not found at bin",
            "cause": "Mis-bin or stockout",
            "action": "Cycle count bin; raise PO if stockout"
          },
          {
            "symptom": "Wrong hinge issued",
            "cause": "Similar SKU adjacent bin",
            "action": "Separate cranks; double-scan verify"
          },
          {
            "symptom": "Scale count variance",
            "cause": "Scale not zeroed",
            "action": "Zero scale; use count tray"
          },
          {
            "symptom": "Inventory negative in system",
            "cause": "Missed return scan",
            "action": "Process return scan; adjust with supervisor"
          },
          {
            "symptom": "Damaged box on receipt",
            "cause": "Supplier packing failure",
            "action": "Photo; quarantine; notify purchasing"
          },
          {
            "symptom": "Glue expired on shelf",
            "cause": "FIFO not followed",
            "action": "Remove expired; cycle count adhesive bin"
          }
        ],
        "hi": [
          {
            "symptom": "SKU not found",
            "cause": "mis-bin/stockout",
            "action": "cycle count; raise PO"
          },
          {
            "symptom": "wrong hinge",
            "cause": "similar SKU adjacent",
            "action": "separate cranks; double-scan"
          },
          {
            "symptom": "scale variance",
            "cause": "not zeroed",
            "action": "zero scale; count tray"
          },
          {
            "symptom": "inventory negative",
            "cause": "missed return scan",
            "action": "return scan; supervisor adjust"
          },
          {
            "symptom": "damaged receipt",
            "cause": "supplier packing fail",
            "action": "photo quarantine notify"
          },
          {
            "symptom": "glue expired",
            "cause": "FIFO not followed",
            "action": "remove expired; cycle count"
          }
        ],
        "kn": [
          {
            "symptom": "SKU not found",
            "cause": "mis-bin/stockout",
            "action": "cycle count PO"
          },
          {
            "symptom": "wrong hinge",
            "cause": "similar SKU",
            "action": "double-scan verify"
          },
          {
            "symptom": "scale variance",
            "cause": "not zeroed",
            "action": "zero scale tray"
          },
          {
            "symptom": "inventory negative",
            "cause": "missed return",
            "action": "return scan adjust"
          },
          {
            "symptom": "damaged receipt",
            "cause": "supplier fail",
            "action": "photo quarantine"
          },
          {
            "symptom": "glue expired",
            "cause": "FIFO failed",
            "action": "remove expired count"
          }
        ],
        "or": [
          {
            "symptom": "SKU not found",
            "cause": "mis-bin/stockout",
            "action": "cycle count PO"
          },
          {
            "symptom": "wrong hinge",
            "cause": "similar SKU",
            "action": "double-scan verify"
          },
          {
            "symptom": "scale variance",
            "cause": "not zeroed",
            "action": "zero scale tray"
          },
          {
            "symptom": "inventory negative",
            "cause": "missed return",
            "action": "return scan adjust"
          },
          {
            "symptom": "damaged receipt",
            "cause": "supplier fail",
            "action": "photo quarantine"
          },
          {
            "symptom": "glue expired",
            "cause": "FIFO failed",
            "action": "remove expired count"
          }
        ]
      },
      "emergency": {
        "en": [
          "Hit nearest E-stop; call supervisor",
          "Do not restart until area is safe and inspected",
          "Use fire extinguisher only if trained and fire is small"
        ],
        "hi": [
          "निकटतम E-stop दबाएँ; supervisor को call करें",
          "क्षेत्र safe और inspected होने तक restart न करें",
          "प्रशिक्षित हों और आग छोटी हो तभी extinguisher use करें"
        ],
        "kn": [
          "ಹತ್ತಿರದ E-stop; supervisor call",
          "ಪ್ರದೇಶ safe inspected ವರೆ restart ಬೇಡ",
          "trained ಆಗಿದ್ದರೆ small fire extinguisher use"
        ],
        "or": [
          "ନିକଟତମ E-stop; supervisor call",
          "ଅଞ୍ଚଳ safe inspected ପର୍ଯ୍ୟନ୍ତ restart ନୁହେଁ",
          "trained ଏବଂ small fire extinguisher use"
        ]
      },
      "signoff": {
        "en": "Hardware store authorization confirmed.",
        "hi": "Hardware store authorization confirm.",
        "kn": "Hardware store authorization confirmed.",
        "or": "Hardware store authorization confirmed."
      }
    }
  }
];


export export function main() {
  let count = 0;
  for (const [lang, data] of Object.entries(I18N)) {
    writeYaml(`i18n/${lang}.yaml`, data);
    count++;
  }
  for (const m of MACHINES) {
    writeYaml(`machines/${m.id}.yaml`, m);
    count++;
  }
  for (const a of AREAS) {
    writeYaml(`areas/${a.id}.yaml`, a);
    count++;
  }
  for (const [name, data] of Object.entries(SHARED)) {
    writeYaml(`shared/${name}.yaml`, data);
    count++;
  }
  console.log(`seed-content: wrote ${count} YAML files to ${CONTENT}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
