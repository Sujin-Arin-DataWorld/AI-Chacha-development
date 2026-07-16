// 독일어 C1 학습주제 콘텐츠 — 6개 주제.
// 출처: knowledge/german-c1-grammar-redemittel.md (PART I 핵심문법 5선 + 토론 Redemittel/모범 대본).
// 원문에서 발췌·정리한 정적 콘텐츠 — 환각 없이 리포 기반. 독일어 예문은 원문 그대로 인용.
//
// 각 주제: { id, icon, title, subtitle, concept, pitfalls[], examples[], exercises[] }
//  - pitfalls: 학습자가 헷갈리는/어려운 포인트 (⚠) — {point, detail}
//  - examples: {de, ko}
//  - exercises: {prompt, answer, hint?} — 자가확인용(정답 토글). 정답은 문법 규칙에서 도출.

export const GERMAN_TOPICS = [
  {
    id: 'ausklammerung',
    icon: '🏷️',
    title: 'Ausklammerung (외치)',
    subtitle: 'Extraposition — 관계절을 문장 끝으로',
    concept:
      'dass절이나 관계대명사절에서 주어와 동사 사이에 수식어가 너무 많이 들어가 문장 괄호(Satzklammer)가 무거워지는 것을 막기 위해, 관계대명사절을 문장 맨 뒤(최종 동사 뒤)로 보내는 기법입니다. 구어체 토론에서 말의 호흡을 매끄럽게 하는 데 필수적입니다.',
    pitfalls: [
      {
        point: '관계절을 원위치에 두면 청자가 동사를 놓친다',
        detail:
          '주어와 문미 동사 사이에 긴 관계절이 끼면 Satzklammer가 무거워집니다. 관계절을 최종 동사 뒤로 "외치"해서 골격(… möglich wird)을 먼저 들려주세요.',
      },
      {
        point: '뺄 수 있는 건 부가 정보뿐',
        detail:
          '외치 대상은 관계절 같은 수식(부가 정보)입니다. 주어·핵심 목적어 등 문장 골격은 빼지 않습니다.',
      },
      {
        point: '외치해도 관계대명사 일치는 그대로',
        detail:
          '위치만 뒤로 갈 뿐, 관계대명사의 성·수·격은 원래 선행사에 계속 일치시킵니다(das Denken → das).',
      },
    ],
    examples: [
      {
        de: '비추천(무거움): … dass ein Denken, das die Grenzen des bisherigen Wissens sprengt, möglich wird.',
        ko: '기존 지식의 한계를 뛰어넘는 사고가 가능해진다 (관계절이 주어-동사 사이에 끼어 무거움)',
      },
      {
        de: '추천(외치): … dass ein Denken möglich wird, das die Grenzen des bisherigen Wissens sprengt.',
        ko: '동일 의미. 관계절을 동사(wird) 뒤로 보내 골격을 먼저 전달',
      },
      {
        de: 'Es ist wichtig, dass eine Marketingstrategie ausgearbeitet wird, die den langfristigen Erfolg des Produkts garantiert.',
        ko: '제품의 장기적 성공을 보장하는 마케팅 전략이 수립되는 것이 중요하다',
      },
    ],
    exercises: [
      {
        prompt:
          '외치 구조로 바꾸세요: "… dass eine Lösung, die alle Beteiligten zufriedenstellt, gefunden wird."',
        answer: '… dass eine Lösung gefunden wird, die alle Beteiligten zufriedenstellt.',
        hint: '관계절(die … zufriedenstellt)을 최종 동사(gefunden wird) 뒤로.',
      },
      {
        prompt:
          '외치 구조로 바꾸세요: "… dass ein Konzept, das ökologische und ökonomische Ziele verbindet, entwickelt werden muss."',
        answer:
          '… dass ein Konzept entwickelt werden muss, das ökologische und ökonomische Ziele verbindet.',
        hint: '골격(ein Konzept entwickelt werden muss)을 먼저, 관계절을 뒤로.',
      },
      {
        prompt: '외치가 필요한 이유를 한 문장으로: 왜 관계절을 동사 뒤로 보내나요?',
        answer:
          '주어와 문미 동사 사이의 Satzklammer가 무거워져 청자가 동사를 놓치는 것을 막고, 문장 골격을 먼저 전달해 호흡을 매끄럽게 하기 위해서입니다.',
      },
    ],
  },
  {
    id: 'redemittel',
    icon: '💬',
    title: 'Redemittel (표현)',
    subtitle: '토론 6단계 실전 표현',
    concept:
      'C1 토론은 6단계 흐름으로 전개됩니다: ① 상대 진술 해석 → ② 내 입장 제시 → ③ 근거·예시 → ④ 동의/반대/부분동의 반응 → ⑤ 대화 주도·참여 유도 → ⑥ 타협·마무리. 각 단계에 격식 있는 Redemittel을 얹어야 점수가 됩니다.',
    pitfalls: [
      {
        point: '동의/반대만 반복하면 단조롭다',
        detail:
          '부분 동의를 섞으세요: "Das ist zwar ein berechtigter Einwand, aber man darf nicht übersehen, dass …" / "Einerseits …, andererseits …".',
      },
      {
        point: '"Ich denke, dass …" 남발',
        detail:
          'C1에서는 격상 표현으로: "Meines Erachtens …", "Ich bin der festen Überzeugung, dass …", "Ich stehe auf dem Standpunkt, dass …".',
      },
      {
        point: '5단계(참여 유도)를 빼면 독백처럼 들린다',
        detail:
          '상대를 끌어들이는 질문을 넣으세요: "Wie stehen Sie zu diesem Aspekt?", "Welche Erfahrungen haben Sie gemacht?".',
      },
    ],
    examples: [
      {
        de: '① Diese Aussage impliziert für mich, dass …',
        ko: '이 진술은 저에게 ~라는 점을 내포하고 있습니다 (해석 단계)',
      },
      {
        de: '② Ich bin der festen Überzeugung, dass …',
        ko: '저는 ~라고 굳게 확신합니다 (입장 제시)',
      },
      {
        de: '③ Dies lässt sich darauf zurückführen, dass … / Ein anschauliches Beispiel dafür liefert …',
        ko: '이것은 ~에 기인합니다 / 이에 대한 직관적 예시는 ~가 제공합니다 (근거·예시)',
      },
      {
        de: '⑥ Lassen Sie uns einen Mittelweg finden: Könnten wir uns darauf einigen, dass …',
        ko: '절충안을 찾아봅시다. ~라는 점에는 합의할 수 있을까요? (타협)',
      },
    ],
    exercises: [
      {
        prompt: '"내 생각엔 ~를 고려해야 한다"를 C1 격식 표현으로 쓰세요.',
        answer: 'Meines Erachtens sollte man hierbei berücksichtigen, dass …',
        hint: 'Ich denke 대신 Meines Erachtens.',
      },
      {
        prompt: '부분 동의(타당하지만 간과하면 안 되는 점이 있음)를 표현하세요.',
        answer: 'Das ist zwar ein berechtigter Einwand, aber man darf nicht übersehen, dass …',
        hint: 'zwar … aber … 구조.',
      },
      {
        prompt: '상대의 참여를 유도하는 질문(5단계)을 하나 쓰세요.',
        answer: 'Wie stehen Sie zu diesem spezifischen Aspekt? / Welche Erfahrungen haben Sie in diesem Zusammenhang gemacht?',
      },
    ],
  },
  {
    id: 'grammar',
    icon: '📖',
    title: '문법 심화',
    subtitle: 'Substantivierung · Partizipialattribute',
    concept:
      '두 가지 압축 기법입니다. ② 동사의 명사화 + 부정관사 ein: 일반 개념(das Denken)이 아니라 "하나의 독특한 방식의 사고"를 나타낼 때 ein + 명사화 동사 + 관계절로 수식합니다. ④ 분사 수식(Partizipialattribut): 관계절 대신 분사(Partizip I/II)를 형용사처럼 명사 앞에 놓아 정보를 압축합니다.',
    pitfalls: [
      {
        point: 'das Denken vs ein Denken',
        detail:
          '일반 개념은 정관사(das Denken), 특정 속성을 지닌 "일종의 사고"는 부정관사(ein Denken, das …). 관사가 의미를 바꿉니다.',
      },
      {
        point: 'Partizip I vs Partizip II',
        detail:
          'Partizip I(-end)은 능동·진행(die steigende Zahl), Partizip II는 완료·수동(die beschlossenen Maßnahmen). 방향이 반대입니다.',
      },
      {
        point: 'Gerundiv (zu + Partizip I) = 미래 의무',
        detail:
          '"die zu bewältigenden Herausforderungen" = 해결해야 할(=bewältigt werden müssen) 난제들. "당해야 할" 수동·의무 의미.',
      },
    ],
    examples: [
      {
        de: 'ein Handeln, das von ethischen Prinzipien geleitet wird',
        ko: '윤리적 원칙에 의해 인도되는 일종의 행동 방식 (명사화 + ein)',
      },
      {
        de: 'die von der Regierung beschlossenen Maßnahmen (= die Maßnahmen, die … beschlossen wurden)',
        ko: '정부에 의해 결정된 조치들 (Partizip II 수식 = 관계절 압축)',
      },
      {
        de: 'die zu bewältigenden Herausforderungen (= die Herausforderungen, die bewältigt werden müssen)',
        ko: '해결해야 할 난제들 (Gerundiv: zu + Partizip I)',
      },
    ],
    exercises: [
      {
        prompt: '관계절을 Partizip II 수식으로 압축: "die Studie, die im letzten Jahr veröffentlicht wurde"',
        answer: 'die im letzten Jahr veröffentlichte Studie',
        hint: '관계절 → 분사(veröffentlicht) + 어미를 명사 앞으로.',
      },
      {
        prompt: 'Gerundiv로 바꾸세요: "die Aufgaben, die erledigt werden müssen"',
        answer: 'die zu erledigenden Aufgaben',
        hint: 'zu + Partizip I(-end) + 형용사 어미.',
      },
      {
        prompt: '정관사/부정관사 중 어느 쪽? "특정한, 이상에 의해 인도되는 하나의 추구"',
        answer: 'ein Streben, das von Idealen geleitet wird — 부정관사 ein (일반 개념이 아니라 특정 방식)',
      },
    ],
  },
  {
    id: 'konjunktiv',
    icon: '⚡',
    title: 'Konjunktiv II 과거',
    subtitle: 'Irreale Bedingungssätze in der Vergangenheit',
    concept:
      '"과거에 ~가 없었더라면, ~하지 못했을 것이다"라는 비현실 가정으로 내 주장의 타당성이나 예시의 중요성을 극대화할 때 씁니다. 구조: Wenn + 주어 + P.P + hätte/wäre, + hätte/wäre + 주어 + P.P.',
    pitfalls: [
      {
        point: 'hätte vs wäre',
        detail:
          '본동사의 완료 조동사에 따라 선택합니다. 타동사·대부분 동사는 hätte + P.P, 이동·상태변화 동사는 wäre + P.P.',
      },
      {
        point: '비현실 수동은 wäre … worden',
        detail:
          '"… wäre nie erfunden worden"(결코 발명되지 못했을 것이다)처럼 과거 비현실 수동은 wäre + P.P + worden.',
      },
      {
        point: 'würde 남발 회피',
        detail:
          '과거 비현실에서 본동사는 würde가 아니라 hätte/wäre + P.P로 표현합니다.',
      },
    ],
    examples: [
      {
        de: 'Wenn es diese visionäre Vorstellung nicht gegeben hätte, wäre das moderne Flugzeug nie erfunden worden.',
        ko: '이 선구적 상상이 없었더라면, 현대 비행기는 결코 발명되지 못했을 것이다',
      },
      {
        de: 'Wenn es … nicht den utopischen Traum gegeben hätte, …, hätte die moderne Kryonik-Forschung überhaupt nicht initiiert werden können.',
        ko: '~라는 유토피아적 꿈이 없었더라면, 현대 냉동보존 연구는 애초에 시작될 수조차 없었을 것이다',
      },
    ],
    exercises: [
      {
        prompt: '비현실 과거로 바꾸세요: "Ohne das Internet haben wir keinen schnellen Zugang." (과거 가정으로)',
        answer:
          'Wenn es das Internet nicht gegeben hätte, hätten wir keinen schnellen Zugang gehabt.',
        hint: 'Wenn … nicht gegeben hätte, … hätte … gehabt.',
      },
      {
        prompt: '빈칸: "Wenn er früher gekommen ___, ___ er den Zug erreicht." (그가 더 일찍 왔더라면 기차를 탔을 것)',
        answer: 'Wenn er früher gekommen wäre, hätte er den Zug erreicht.',
        hint: 'kommen은 wäre, erreichen은 hätte.',
      },
      {
        prompt: '과거 비현실 수동으로: "이 조치가 결정되지 않았더라면"',
        answer: 'Wenn diese Maßnahme nicht beschlossen worden wäre, …',
        hint: 'wäre + P.P + worden.',
      },
    ],
  },
  {
    id: 'passiv',
    icon: '🎭',
    title: 'Passiv 형태',
    subtitle: 'Passiversatzformen — 수동태 대체 표현',
    concept:
      'werden 수동을 남발하면 글과 말이 지루해집니다. C1 에세이·발표에서는 수동 의미를 내포한 격식 있는 대체 표현을 섞어 씁니다: ① sich lassen + Infinitiv, ② sein + zu + Infinitiv, ③ -bar/-lich 형용사.',
    pitfalls: [
      {
        point: 'sich lassen + Inf = kann … werden',
        detail:
          '"Das Problem lässt sich leicht lösen." = Das Problem kann leicht gelöst werden. (능동형으로 가능 수동)',
      },
      {
        point: 'sein + zu + Inf = 의무 또는 가능',
        detail:
          '"Die Entscheidungen sind zu prüfen." = müssen geprüft werden(의무) 또는 können geprüft werden(가능). 문맥으로 구분합니다.',
      },
      {
        point: '-bar/-lich = 가능 수동',
        detail:
          '"nicht nachvollziehbar" = kann nicht nachvollzogen werden. 형용사 하나로 수동+가능을 압축.',
      },
    ],
    examples: [
      {
        de: 'Das Problem lässt sich leicht lösen. (= … kann leicht gelöst werden.)',
        ko: '그 문제는 쉽게 해결될 수 있다',
      },
      {
        de: 'Die zu treffenden Entscheidungen sind sorgfältig zu prüfen. (= … müssen sorgfältig geprüft werden.)',
        ko: '내려야 할 결정들은 신중히 검토되어야 한다',
      },
      {
        de: 'Diese Theorie ist wissenschaftlich nicht nachvollziehbar. (= … kann nicht nachvollzogen werden.)',
        ko: '이 이론은 과학적으로 납득될 수 없다',
      },
    ],
    exercises: [
      {
        prompt: 'sich lassen으로 바꾸세요: "Der Fehler kann schnell behoben werden."',
        answer: 'Der Fehler lässt sich schnell beheben.',
        hint: 'kann … werden → lässt sich + Infinitiv.',
      },
      {
        prompt: 'sein + zu 로 바꾸세요: "Die Aufgaben müssen bis Freitag erledigt werden."',
        answer: 'Die Aufgaben sind bis Freitag zu erledigen.',
        hint: 'müssen … werden → sind … zu + Infinitiv.',
      },
      {
        prompt: '-bar 형용사로: "Diese Daten können nicht überprüft werden."',
        answer: 'Diese Daten sind nicht überprüfbar.',
        hint: 'können … werden → -bar 형용사.',
      },
    ],
  },
  {
    id: 'konversation',
    icon: '🗣️',
    title: '회화 연습',
    subtitle: '반박 무력화 3단계 · 실전 대본',
    concept:
      'C1 토론에서 상대의 반박을 무력화하는 최고의 전술은 [부분 인정 → 도구적 가치로 한계 지정 → 내 핵심 가치 재강조]의 3단계 흐름입니다. 즉시 반박하지 말고 먼저 양보한 뒤, 상대의 팩트를 "도구"로 재정의하고, 내 관점을 상위에 놓습니다.',
    pitfalls: [
      {
        point: '즉시 반박은 하수',
        detail:
          '먼저 상대 팩트를 쿨하게 인정하세요: "Da haben Sie zweifellos recht: …". 긴장을 낮추고 신뢰를 얻습니다.',
      },
      {
        point: '팩트를 부정하지 말고 역할을 축소',
        detail:
          '상대 지식이 틀렸다고 하지 말고 "lediglich als Werkzeug fungieren"(단지 도구일 뿐)으로 역할을 재정의합니다.',
      },
      {
        point: '마무리에 되질문으로 주도권 회수',
        detail:
          '"Wie stehen Sie zu dieser Unterscheidung?"처럼 되물어 대화 주도권을 가져옵니다.',
      },
    ],
    examples: [
      {
        de: '① 양보: Da haben Sie zweifellos recht: Ohne die präzisen Berechnungen … wäre die Umsetzung unmöglich.',
        ko: '당신 말이 분명 옳습니다: 정밀한 계산 없이는 실현이 불가능했겠지요 (부분 인정)',
      },
      {
        de: '② 역할 제한: Allerdings fungiert das Wissen hierbei lediglich als Werkzeug.',
        ko: '그러나 여기서 지식은 단지 도구로서 기능할 뿐입니다 (한계 지정)',
      },
      {
        de: '③ 재강조: Die Fantasie bestimmt das architektonische Ziel, das Wissen ist nur der Bauarbeiter. Wie stehen Sie zu dieser Unterscheidung?',
        ko: '상상력이 건축적 목표를 정하고, 지식은 그 길을 닦는 인부일 뿐입니다. 이 구분에 대해 어떻게 생각하십니까? (재강조 + 되질문)',
      },
    ],
    exercises: [
      {
        prompt:
          '상대 공격: "경험 없는 아이디어는 쓸모없다." → 3단계(양보→역할제한→재강조)로 방어를 구성해 보세요.',
        answer:
          '① Da haben Sie recht, dass Erfahrung wichtig ist. ② Allerdings dient Erfahrung hierbei lediglich als Grundlage. ③ Es ist die Idee, die die Richtung vorgibt — Erfahrung allein schafft nichts Neues. Wie sehen Sie das?',
        hint: '인정 → "lediglich als …" → 내 핵심 가치 + 되질문.',
      },
      {
        prompt: '양보를 표현하는 대표 어구 하나를 쓰세요.',
        answer: 'Da haben Sie zweifellos recht: …',
      },
      {
        prompt: '대화 주도권을 되찾는 마무리 질문을 하나 쓰세요.',
        answer: 'Wie stehen Sie zu dieser Unterscheidung? / Wie sehen Sie das?',
      },
    ],
  },
]

export function getTopicById(id) {
  return GERMAN_TOPICS.find((t) => t.id === id) || null
}
