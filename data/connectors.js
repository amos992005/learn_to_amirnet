/* Academic Logical Connectors (VIP).
   108 connectors for sentence completions, restatements, and reading comprehension. */
export const CONNECTORS = [
{
"id": "c001",
"en": "albeit",
"he": "אף כי, למרות ש-",
"pos": "ויתור",
"ex": "The film, albeit short, was powerful.",
"exHe": "הסרט, אף כי קצר, היה עוצמתי.",
"src": "connector",
"tag": "concession"
},
{
"id": "c002",
"en": "notwithstanding",
"he": "למרות, על אף",
"pos": "ויתור",
"ex": "Notwithstanding the risks, they proceeded.",
"exHe": "למרות הסיכונים, הם המשיכו.",
"src": "connector",
"tag": "concession"
},
{
"id": "c003",
"en": "whereas",
"he": "בעוד ש-, לעומת זאת",
"pos": "ניגוד",
"ex": "Whereas the north is cold, the south is mild.",
"exHe": "בעוד שהצפון קר, הדרום נוח.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c004",
"en": "nevertheless",
"he": "למרות זאת",
"pos": "ניגוד",
"ex": "It was raining; nevertheless, we walked.",
"exHe": "ירד גשם; למרות זאת, הלכנו ברגל.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c005",
"en": "nonetheless",
"he": "אף על פי כן",
"pos": "ניגוד",
"ex": "The evidence is thin; nonetheless, it matters.",
"exHe": "הראיות דלות; אף על פי כן, זה חשוב.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c006",
"en": "conversely",
"he": "להיפך, לעומת זאת",
"pos": "ניגוד",
"ex": "Costs fell; conversely, prices rose.",
"exHe": "העלויות ירדו; לעומת זאת, המחירים עלו.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c007",
"en": "contradictory",
"he": "סותר",
"pos": "ניגוד",
"ex": "The two witnesses gave contradictory accounts.",
"exHe": "שני העדים מסרו גרסאות סותרות.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c008",
"en": "in contrast",
"he": "לעומת זאת, בניגוד לכך",
"pos": "ניגוד",
"ex": "In contrast to earlier studies, this one found no link.",
"exHe": "בניגוד למחקרים קודמים, זה לא מצא קשר.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c009",
"en": "on the contrary",
"he": "להיפך",
"pos": "ניגוד",
"ex": "He was not lazy; on the contrary, he overworked.",
"exHe": "הוא לא היה עצלן; להיפך, הוא עבד יותר מדי.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c010",
"en": "rather than",
"he": "במקום, ולא",
"pos": "ניגוד",
"ex": "He chose silence rather than argument.",
"exHe": "הוא בחר בשתיקה ולא בוויכוח.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c011",
"en": "instead",
"he": "במקום זאת",
"pos": "ניגוד",
"ex": "The meeting was cancelled; instead, they emailed.",
"exHe": "הפגישה בוטלה; במקום זאת הם שלחו דוא״ל.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c012",
"en": "alternatively",
"he": "לחלופין",
"pos": "ניגוד",
"ex": "You can pay now or, alternatively, at delivery.",
"exHe": "אפשר לשלם עכשיו או, לחלופין, במסירה.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c013",
"en": "while",
"he": "בעוד ש-, כאשר",
"pos": "ניגוד",
"ex": "While he was ill, the work continued.",
"exHe": "בעוד שהוא היה חולה, העבודה נמשכה.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c014",
"en": "unlike",
"he": "שלא כמו",
"pos": "ניגוד",
"ex": "Unlike her brother, she loves maths.",
"exHe": "שלא כמו אחיה, היא אוהבת מתמטיקה.",
"src": "connector",
"tag": "contrast"
},
{
"id": "c015",
"en": "despite",
"he": "למרות",
"pos": "ויתור",
"ex": "Despite the noise, he slept.",
"exHe": "למרות הרעש, הוא ישן.",
"src": "connector",
"tag": "concession"
},
{
"id": "c016",
"en": "although",
"he": "למרות ש-, אף על פי ש-",
"pos": "ויתור",
"ex": "Although it rained, the game continued.",
"exHe": "למרות שירד גשם, המשחק נמשך.",
"src": "connector",
"tag": "concession"
},
{
"id": "c017",
"en": "though",
"he": "אף כי",
"pos": "ויתור",
"ex": "Though tired, she finished the report.",
"exHe": "אף שעייפה, היא סיימה את הדוח.",
"src": "connector",
"tag": "concession"
},
{
"id": "c018",
"en": "even though",
"he": "אף על פי ש-",
"pos": "ויתור",
"ex": "Even though he apologized, she was upset.",
"exHe": "אף על פי שהתנצל, היא הייתה פגועה.",
"src": "connector",
"tag": "concession"
},
{
"id": "c019",
"en": "even so",
"he": "אפילו כך",
"pos": "ויתור",
"ex": "The task is hard; even so, it is possible.",
"exHe": "המשימה קשה; אפילו כך, היא אפשרית.",
"src": "connector",
"tag": "concession"
},
{
"id": "c020",
"en": "granted that",
"he": "בהנחה ש-, אמנם",
"pos": "ויתור",
"ex": "Granted that it is costly, it is worth it.",
"exHe": "אמנם זה יקר, אך זה שווה.",
"src": "connector",
"tag": "concession"
},
{
"id": "c021",
"en": "admittedly",
"he": "יש להודות ש-",
"pos": "ויתור",
"ex": "Admittedly, the plan has flaws.",
"exHe": "יש להודות שלתוכנית יש פגמים.",
"src": "connector",
"tag": "concession"
},
{
"id": "c022",
"en": "in spite of",
"he": "חרף, למרות",
"pos": "ויתור",
"ex": "In spite of the delay, they arrived on time.",
"exHe": "חרף העיכוב, הם הגיעו בזמן.",
"src": "connector",
"tag": "concession"
},
{
"id": "c023",
"en": "meanwhile",
"he": "בינתיים",
"pos": "זמן",
"ex": "Meanwhile, the price kept climbing.",
"exHe": "בינתיים, המחיר המשיך לטפס.",
"src": "connector",
"tag": "time"
},
{
"id": "c024",
"en": "subsequently",
"he": "לאחר מכן",
"pos": "זמן",
"ex": "He was arrested and subsequently released.",
"exHe": "הוא נעצר ולאחר מכן שוחרר.",
"src": "connector",
"tag": "time"
},
{
"id": "c025",
"en": "thereafter",
"he": "לאחר מכן, מאז",
"pos": "זמן",
"ex": "Thereafter, the rules changed.",
"exHe": "מאז, הכללים השתנו.",
"src": "connector",
"tag": "time"
},
{
"id": "c026",
"en": "formerly",
"he": "בעבר, לשעבר",
"pos": "זמן",
"ex": "The building was formerly a school.",
"exHe": "הבניין היה בעבר בית ספר.",
"src": "connector",
"tag": "time"
},
{
"id": "c027",
"en": "henceforth",
"he": "מכאן ואילך",
"pos": "זמן",
"ex": "Henceforth, all requests must be written.",
"exHe": "מכאן ואילך, כל הבקשות חייבות להיות בכתב.",
"src": "connector",
"tag": "time"
},
{
"id": "c028",
"en": "eventually",
"he": "בסופו של דבר",
"pos": "זמן",
"ex": "Eventually, they found a solution.",
"exHe": "בסופו של דבר, הם מצאו פתרון.",
"src": "connector",
"tag": "time"
},
{
"id": "c029",
"en": "ultimately",
"he": "בסופו של דבר, בסופו של כי",
"pos": "זמן",
"ex": "Ultimately, the decision rests with her.",
"exHe": "בסופו של דבר, ההחלטה בידיה.",
"src": "connector",
"tag": "time"
},
{
"id": "c030",
"en": "simultaneously",
"he": "במקביל",
"pos": "זמן",
"ex": "The two events occurred simultaneously.",
"exHe": "שני האירועים התרחשו במקביל.",
"src": "connector",
"tag": "time"
},
{
"id": "c031",
"en": "previously",
"he": "לפני כן",
"pos": "זמן",
"ex": "She had previously worked abroad.",
"exHe": "לפני כן היא עבדה בחו״ל.",
"src": "connector",
"tag": "time"
},
{
"id": "c032",
"en": "prior to",
"he": "לפני",
"pos": "זמן",
"ex": "Prior to 1990, few owned computers.",
"exHe": "לפני 1990, מעטים החזיקו מחשבים.",
"src": "connector",
"tag": "time"
},
{
"id": "c033",
"en": "initially",
"he": "בהתחלה",
"pos": "זמן",
"ex": "Initially, the drug showed promise.",
"exHe": "בהתחלה, התרופה נראתה מבטיחה.",
"src": "connector",
"tag": "time"
},
{
"id": "c034",
"en": "once",
"he": "ברגע ש-, פעם",
"pos": "זמן",
"ex": "Once the rain stopped, we left.",
"exHe": "ברגע שהגשם פסק, יצאנו.",
"src": "connector",
"tag": "time"
},
{
"id": "c035",
"en": "until",
"he": "עד ש-",
"pos": "זמן",
"ex": "Wait until the light turns green.",
"exHe": "חכה עד שהאור יתחלף לירוק.",
"src": "connector",
"tag": "time"
},
{
"id": "c036",
"en": "no sooner",
"he": "ברגע ש-, מיד",
"pos": "זמן",
"ex": "No sooner had he left than it rained.",
"exHe": "ברגע שהוא יצא, ירד גשם.",
"src": "connector",
"tag": "time"
},
{
"id": "c037",
"en": "therefore",
"he": "לכן",
"pos": "סיבה/תוצאה",
"ex": "Demand rose; therefore, prices increased.",
"exHe": "הביקוש עלה; לכן, המחירים עלו.",
"src": "connector",
"tag": "cause"
},
{
"id": "c038",
"en": "consequently",
"he": "כתוצאה מכך",
"pos": "סיבה/תוצאה",
"ex": "He missed the deadline; consequently, he lost the contract.",
"exHe": "הוא פספס את המועד; כתוצאה מכך, איבד את החוזה.",
"src": "connector",
"tag": "cause"
},
{
"id": "c039",
"en": "thus",
"he": "לפיכך, כך",
"pos": "סיבה/תוצאה",
"ex": "The evidence is weak; thus the claim fails.",
"exHe": "הראיות חלשות; לפיכך הטענה נכשלת.",
"src": "connector",
"tag": "cause"
},
{
"id": "c040",
"en": "hence",
"he": "מכאן ש-, לפיכך",
"pos": "סיבה/תוצאה",
"ex": "The data are incomplete; hence the uncertainty.",
"exHe": "הנתונים חסרים; מכאן אי-הוודאות.",
"src": "connector",
"tag": "cause"
},
{
"id": "c041",
"en": "accordingly",
"he": "בהתאם לכך",
"pos": "סיבה/תוצאה",
"ex": "The rules changed, and we acted accordingly.",
"exHe": "הכללים השתנו, ופעלנו בהתאם לכך.",
"src": "connector",
"tag": "cause"
},
{
"id": "c042",
"en": "as a result",
"he": "כתוצאה מכך",
"pos": "סיבה/תוצאה",
"ex": "As a result of the strike, schools closed.",
"exHe": "כתוצאה מהשביתה, בתי הספר נסגרו.",
"src": "connector",
"tag": "cause"
},
{
"id": "c043",
"en": "owing to",
"he": "בגלל, עקב",
"pos": "סיבה/תוצאה",
"ex": "Owing to fog, all flights were delayed.",
"exHe": "עקב ערפל, כל הטיסות עוכבו.",
"src": "connector",
"tag": "cause"
},
{
"id": "c044",
"en": "due to",
"he": "בגלל, עקב",
"pos": "סיבה/תוצאה",
"ex": "The delay was due to technical problems.",
"exHe": "העיכוב נגרם בגלל בעיות טכניות.",
"src": "connector",
"tag": "cause"
},
{
"id": "c045",
"en": "stem from",
"he": "לנבוע מ-, לנבוע מ-",
"pos": "סיבה/תוצאה",
"ex": "Many conflicts stem from misunderstandings.",
"exHe": "קונפליקטים רבים נובעים מאי-הבנות.",
"src": "connector",
"tag": "cause"
},
{
"id": "c046",
"en": "give rise to",
"he": "לגרום ל-, לעורר",
"pos": "סיבה/תוצאה",
"ex": "Poverty gives rise to crime.",
"exHe": "העוני מוליד פשיעה.",
"src": "connector",
"tag": "cause"
},
{
"id": "c047",
"en": "account for",
"he": "להסביר, להוות",
"pos": "סיבה/תוצאה",
"ex": "Biology accounts for much of the difference.",
"exHe": "הביולוגיה מסבירה חלק ניכר מההבדל.",
"src": "connector",
"tag": "cause"
},
{
"id": "c048",
"en": "result in",
"he": "לגרום ל-, להביא ל-",
"pos": "סיבה/תוצאה",
"ex": "The cuts resulted in layoffs.",
"exHe": "הקיצוצים הביאו לפיטורים.",
"src": "connector",
"tag": "cause"
},
{
"id": "c049",
"en": "lead to",
"he": "להוביל ל-",
"pos": "סיבה/תוצאה",
"ex": "Poor diet can lead to disease.",
"exHe": "תזונה לקויה עלולה להוביל למחלה.",
"src": "connector",
"tag": "cause"
},
{
"id": "c050",
"en": "contribute to",
"he": "לתרום ל-",
"pos": "סיבה/תוצאה",
"ex": "Overfishing contributes to the decline.",
"exHe": "דיג יתר תורם לירידה.",
"src": "connector",
"tag": "cause"
},
{
"id": "c051",
"en": "be attributed to",
"he": "להזקף לזכות/לחובת",
"pos": "סיבה/תוצאה",
"ex": "The success is attributed to teamwork.",
"exHe": "ההצלחה מיוחסת לעבודת צוות.",
"src": "connector",
"tag": "cause"
},
{
"id": "c052",
"en": "for this reason",
"he": "מסיבה זו",
"pos": "סיבה/תוצאה",
"ex": "For this reason, the study was repeated.",
"exHe": "מסיבה זו, המחקר חזר על עצמו.",
"src": "connector",
"tag": "cause"
},
{
"id": "c053",
"en": "in order to",
"he": "כדי ל-",
"pos": "מטרה",
"ex": "She left early in order to catch the train.",
"exHe": "היא יצאה מוקדם כדי לתפוס את הרכבת.",
"src": "connector",
"tag": "purpose"
},
{
"id": "c054",
"en": "so as to",
"he": "כדי ל-",
"pos": "מטרה",
"ex": "He whispered so as to avoid waking the baby.",
"exHe": "הוא לחש כדי לא להעיר את התינוק.",
"src": "connector",
"tag": "purpose"
},
{
"id": "c055",
"en": "so that",
"he": "כדי ש-, כך ש-",
"pos": "מטרה",
"ex": "Speak louder so that everyone can hear.",
"exHe": "דבר בקול רם כדי שכולם ישמעו.",
"src": "connector",
"tag": "purpose"
},
{
"id": "c056",
"en": "lest",
"he": "פן, שמא",
"pos": "מטרה",
"ex": "She spoke softly lest he wake.",
"exHe": "היא דיברה בשקט פן יתעורר.",
"src": "connector",
"tag": "purpose"
},
{
"id": "c057",
"en": "provided that",
"he": "בתנאי ש-",
"pos": "תנאי",
"ex": "You may go, provided that you return by ten.",
"exHe": "אתה רשאי ללכת, בתנאי שתחזור עד עשר.",
"src": "connector",
"tag": "condition"
},
{
"id": "c058",
"en": "unless",
"he": "אלא אם כן",
"pos": "תנאי",
"ex": "You will fail unless you study.",
"exHe": "תיכשל אלא אם כן תלמד.",
"src": "connector",
"tag": "condition"
},
{
"id": "c059",
"en": "as long as",
"he": "כל עוד",
"pos": "תנאי",
"ex": "You can stay as long as you keep quiet.",
"exHe": "אתה יכול להישאר כל עוד אתה שותק.",
"src": "connector",
"tag": "condition"
},
{
"id": "c060",
"en": "in the event that",
"he": "במקרה ש-",
"pos": "תנאי",
"ex": "In the event that it rains, the trip is cancelled.",
"exHe": "במקרה שירד גשם, הטיול מבוטל.",
"src": "connector",
"tag": "condition"
},
{
"id": "c061",
"en": "otherwise",
"he": "אחרת, אחרת (אם לא)",
"pos": "תנאי",
"ex": "Hurry; otherwise we will be late.",
"exHe": "מהר; אחרת נאחר.",
"src": "connector",
"tag": "condition"
},
{
"id": "c062",
"en": "in case",
"he": "למקרה ש-",
"pos": "תנאי",
"ex": "Take an umbrella in case it rains.",
"exHe": "קח מטריה למקרה שירד גשם.",
"src": "connector",
"tag": "condition"
},
{
"id": "c063",
"en": "whether",
"he": "האם, בין אם",
"pos": "תנאי",
"ex": "It matters whether he agrees.",
"exHe": "זה משנה אם הוא מסכים.",
"src": "connector",
"tag": "condition"
},
{
"id": "c064",
"en": "if only",
"he": "לו רק",
"pos": "תנאי",
"ex": "If only we had left earlier.",
"exHe": "לו רק יצאנו קודם.",
"src": "connector",
"tag": "condition"
},
{
"id": "c065",
"en": "in addition",
"he": "בנוסף",
"pos": "הוספה",
"ex": "In addition, the scheme saves money.",
"exHe": "בנוסף, התוכנית חוסכת כסף.",
"src": "connector",
"tag": "addition"
},
{
"id": "c066",
"en": "moreover",
"he": "יתרה מכך",
"pos": "הוספה",
"ex": "Moreover, the plan is cheap.",
"exHe": "יתרה מכך, התוכנית זולה.",
"src": "connector",
"tag": "addition"
},
{
"id": "c067",
"en": "furthermore",
"he": "בנוסף לכך",
"pos": "הוספה",
"ex": "Furthermore, the data are reliable.",
"exHe": "בנוסף לכך, הנתונים אמינים.",
"src": "connector",
"tag": "addition"
},
{
"id": "c068",
"en": "besides",
"he": "חוץ מזה, מלבד",
"pos": "הוספה",
"ex": "Besides, no one objected.",
"exHe": "חוץ מזה, אף אחד לא התנגד.",
"src": "connector",
"tag": "addition"
},
{
"id": "c069",
"en": "likewise",
"he": "באופן דומה, אף כן",
"pos": "הוספה",
"ex": "He refused; likewise, so did she.",
"exHe": "הוא סירב; באופן דומה, גם היא.",
"src": "connector",
"tag": "addition"
},
{
"id": "c070",
"en": "similarly",
"he": "באופן דומה",
"pos": "הוספה",
"ex": "Similarly, the other cases improved.",
"exHe": "באופן דומה, שאר המקרים השתפרו.",
"src": "connector",
"tag": "addition"
},
{
"id": "c071",
"en": "as well as",
"he": "כמו גם, בנוסף ל-",
"pos": "הוספה",
"ex": "She speaks French as well as English.",
"exHe": "היא דוברת צרפתית כמו גם אנגלית.",
"src": "connector",
"tag": "addition"
},
{
"id": "c072",
"en": "not only … but also",
"he": "לא רק … אלא גם",
"pos": "הוספה",
"ex": "Not only did he win, but he also set a record.",
"exHe": "לא רק שהוא ניצח, אלא גם קבע שיא.",
"src": "connector",
"tag": "addition"
},
{
"id": "c073",
"en": "in particular",
"he": "ביתר פרט, במיוחד",
"pos": "הוספה",
"ex": "In particular, young people were affected.",
"exHe": "במיוחד, צעירים נפגעו.",
"src": "connector",
"tag": "addition"
},
{
"id": "c074",
"en": "namely",
"he": "כלומר, דהיינו",
"pos": "הבהרה",
"ex": "Two factors, namely cost and time, matter.",
"exHe": "שני גורמים, דהיינו עלות וזמן, חשובים.",
"src": "connector",
"tag": "clarify"
},
{
"id": "c075",
"en": "that is",
"he": "כלומר",
"pos": "הבהרה",
"ex": "The rule, that is, the main one, applies.",
"exHe": "הכלל, כלומר העיקרי, חל.",
"src": "connector",
"tag": "clarify"
},
{
"id": "c076",
"en": "in other words",
"he": "במילים אחרות",
"pos": "הבהרה",
"ex": "In other words, the plan failed.",
"exHe": "במילים אחרות, התוכנית נכשלה.",
"src": "connector",
"tag": "clarify"
},
{
"id": "c077",
"en": "to put it differently",
"he": "בניסוח אחר",
"pos": "הבהרה",
"ex": "To put it differently, we are stuck.",
"exHe": "בניסוח אחר, אנחנו תקועים.",
"src": "connector",
"tag": "clarify"
},
{
"id": "c078",
"en": "for example",
"he": "לדוגמה",
"pos": "דוגמה",
"ex": "For example, whales are mammals.",
"exHe": "לדוגמה, לווייתנים הם יונקים.",
"src": "connector",
"tag": "example"
},
{
"id": "c079",
"en": "for instance",
"he": "לדוגמה",
"pos": "דוגמה",
"ex": "For instance, the cost doubled.",
"exHe": "לדוגמה, העלות הוכפלה.",
"src": "connector",
"tag": "example"
},
{
"id": "c080",
"en": "such as",
"he": "כגון",
"pos": "דוגמה",
"ex": "Fruits such as apples are healthy.",
"exHe": "פירות כגון תפוחים בריאים.",
"src": "connector",
"tag": "example"
},
{
"id": "c081",
"en": "to illustrate",
"he": "לשם המחשה",
"pos": "דוגמה",
"ex": "To illustrate, consider a simple case.",
"exHe": "לשם המחשה, שקול מקרה פשוט.",
"src": "connector",
"tag": "example"
},
{
"id": "c082",
"en": "in fact",
"he": "למעשה",
"pos": "הדגשה",
"ex": "In fact, the opposite happened.",
"exHe": "למעשה, קרה ההפך.",
"src": "connector",
"tag": "emphasis"
},
{
"id": "c083",
"en": "indeed",
"he": "אכן",
"pos": "הדגשה",
"ex": "Indeed, the results were surprising.",
"exHe": "אכן, התוצאות היו מפתיעות.",
"src": "connector",
"tag": "emphasis"
},
{
"id": "c084",
"en": "above all",
"he": "מעל לכל, במיוחד",
"pos": "הדגשה",
"ex": "Above all, stay calm.",
"exHe": "מעל לכל, שמור על קור רוח.",
"src": "connector",
"tag": "emphasis"
},
{
"id": "c085",
"en": "in essence",
"he": "במהותו",
"pos": "הדגשה",
"ex": "In essence, both plans are the same.",
"exHe": "במהותו, שתי התוכניות זהות.",
"src": "connector",
"tag": "emphasis"
},
{
"id": "c086",
"en": "in general",
"he": "באופן כללי",
"pos": "הכללה",
"ex": "In general, prices are rising.",
"exHe": "באופן כללי, המחירים עולים.",
"src": "connector",
"tag": "generalization"
},
{
"id": "c087",
"en": "on the whole",
"he": "בסך הכל",
"pos": "הכללה",
"ex": "On the whole, the trip went well.",
"exHe": "בסך הכל, הטיול עבר היטב.",
"src": "connector",
"tag": "generalization"
},
{
"id": "c088",
"en": "by and large",
"he": "בסך הכל, בדרך כלל",
"pos": "הכללה",
"ex": "By and large, the system works.",
"exHe": "בסך הכל, המערכת עובדת.",
"src": "connector",
"tag": "generalization"
},
{
"id": "c089",
"en": "as a rule",
"he": "ככלל",
"pos": "הכללה",
"ex": "As a rule, the office opens at eight.",
"exHe": "ככלל, המשרד נפתח בשמונה.",
"src": "connector",
"tag": "generalization"
},
{
"id": "c090",
"en": "tend to",
"he": "נוטים ל-",
"pos": "הכללה",
"ex": "Teenagers tend to sleep late.",
"exHe": "בני נוער נוטים לישון מאוחר.",
"src": "connector",
"tag": "generalization"
},
{
"id": "c091",
"en": "in conclusion",
"he": "לסיכום",
"pos": "סיכום",
"ex": "In conclusion, the evidence is clear.",
"exHe": "לסיכום, הראיות ברורות.",
"src": "connector",
"tag": "summary"
},
{
"id": "c092",
"en": "to sum up",
"he": "לסיכום",
"pos": "סיכום",
"ex": "To sum up, three points stand out.",
"exHe": "לסיכום, שלושה היבטים בולטים.",
"src": "connector",
"tag": "summary"
},
{
"id": "c093",
"en": "overall",
"he": "בסך הכל, כולל",
"pos": "סיכום",
"ex": "Overall, the project succeeded.",
"exHe": "בסך הכל, הפרויקט הצליח.",
"src": "connector",
"tag": "summary"
},
{
"id": "c094",
"en": "in brief",
"he": "בקצרה",
"pos": "סיכום",
"ex": "In brief, the plan needs funding.",
"exHe": "בקצרה, התוכנית צריכה מימון.",
"src": "connector",
"tag": "summary"
},
{
"id": "c095",
"en": "in short",
"he": "בקיצור",
"pos": "סיכום",
"ex": "In short, we cannot afford it.",
"exHe": "בקיצור, אין לנו אפשרות לממן זאת.",
"src": "connector",
"tag": "summary"
},
{
"id": "c096",
"en": "to a large extent",
"he": "במידה רבה",
"pos": "מידה",
"ex": "To a large extent, the outcome was predictable.",
"exHe": "במידה רבה, התוצאה הייתה צפויה.",
"src": "connector",
"tag": "degree"
},
{
"id": "c097",
"en": "by far",
"he": "בהרבה, בהרבה מאוד",
"pos": "מידה",
"ex": "This is by far the best option.",
"exHe": "זו בהרבה האפשרות הטובה ביותר.",
"src": "connector",
"tag": "degree"
},
{
"id": "c098",
"en": "to some extent",
"he": "במידה מסוימת",
"pos": "מידה",
"ex": "To some extent, she is right.",
"exHe": "במידה מסוימת, היא צודקת.",
"src": "connector",
"tag": "degree"
},
{
"id": "c099",
"en": "somewhat",
"he": "מעט, משהו",
"pos": "מידה",
"ex": "The result was somewhat disappointing.",
"exHe": "התוצאה הייתה מעט מאכזבת.",
"src": "connector",
"tag": "degree"
},
{
"id": "c100",
"en": "arguably",
"he": "לכאורה, ניתן לטעון ש-",
"pos": "הסתייגות",
"ex": "Arguably, this is the greatest novel.",
"exHe": "ניתן לטעון שזה הרומן הגדול ביותר.",
"src": "connector",
"tag": "hedge"
},
{
"id": "c101",
"en": "presumably",
"he": "כנראה, מניחים ש-",
"pos": "הסתייגות",
"ex": "Presumably, he forgot the meeting.",
"exHe": "כנראה שהוא שכח את הפגישה.",
"src": "connector",
"tag": "hedge"
},
{
"id": "c102",
"en": "ostensibly",
"he": "לכאורה",
"pos": "הסתייגות",
"ex": "He resigned, ostensibly for health reasons.",
"exHe": "הוא התפטר, לכאורה מסיבות בריאותיות.",
"src": "connector",
"tag": "hedge"
},
{
"id": "c103",
"en": "allegedly",
"he": "לכאורה, על פי החשד",
"pos": "הסתייגות",
"ex": "The funds were allegedly stolen.",
"exHe": "לכאורה הכספים נגנבו.",
"src": "connector",
"tag": "hedge"
},
{
"id": "c104",
"en": "purportedly",
"he": "לכאורה, כביכול",
"pos": "הסתייגות",
"ex": "The letter was purportedly written by him.",
"exHe": "המכתב נכתב כביכול על ידו.",
"src": "connector",
"tag": "hedge"
},
{
"id": "c105",
"en": "ad hoc",
"he": "אד-הוק, למקרה מסוים",
"pos": "אקדמי",
"ex": "They formed an ad hoc committee.",
"exHe": "הם הקימו ועדה אד-הוק.",
"src": "connector",
"tag": "register"
},
{
"id": "c106",
"en": "per se",
"he": "כשלעצמו",
"pos": "אקדמי",
"ex": "It is not a problem per se.",
"exHe": "זה לא проблема כשלעצמו.",
"src": "connector",
"tag": "register"
},
{
"id": "c107",
"en": "vis-à-vis",
"he": "לעומת, ביחס ל-",
"pos": "אקדמי",
"ex": "The policy vis-à-vis migration changed.",
"exHe": "המדיניות ביחס להגירה השתנתה.",
"src": "connector",
"tag": "register"
},
{
"id": "c108",
"en": "a priori",
"he": "מראש, על בסיס הנחה",
"pos": "אקדמי",
"ex": "We cannot decide a priori.",
"exHe": "איננו יכולים להחליט מלכתחילה.",
"src": "connector",
"tag": "register"
}
];
