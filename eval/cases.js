// Gold cases for the grader benchmark.
// Each case is a task plus a strong base response written for this benchmark.
// Truth here is ORDINAL: degrading a response by a known amount must never raise its score,
// and an off-topic or padded response must not beat the real one. No official score is claimed.

const IELTS_T2 = `Some people believe that university education should be free for everyone. Others think students should pay for it. In my opinion, a mixed system is the fairest approach.

On the one hand, free education would open doors for talented students from poor families. In Germany, for example, public universities charge almost no tuition, and many first-generation students graduate and join skilled professions. This benefits the whole economy because the country gains more engineers and doctors. However, free tuition is paid by taxpayers, and not everybody agrees that a person who never attends university should fund those who do.

On the other hand, charging fees makes students take their studies seriously. When young people pay, they choose courses with care and attend lectures regularly. Moreover, fees give universities extra money to improve laboratories and libraries. The problem is that high debts can discourage poor students, who fear they cannot repay the loans after graduation, and some of them give up the idea of studying altogether.

A balanced solution would combine both views. Governments could cover tuition for essential subjects such as medicine and teaching, while students in other fields repay a small part of their cost through income-based loans that are only collected when they earn a good salary. Scholarships should also be available for gifted students.

In conclusion, neither a fully free nor a fully paid system is ideal. A mixed model protects equal opportunity while keeping students and universities accountable for results.`;

const IELTS_T1 = `The table compares the proportion of households with internet access in four countries in 2000, 2010 and 2020.

Overall, access rose sharply in every country over the period, and Country C stayed ahead of the others throughout, while Country D remained the lowest until the final year.

In 2000, Country C led with 30 percent, followed by Country A at 12 percent. Country B and Country D were far behind, at only 5 and 2 percent respectively.

By 2010, all four figures had grown considerably. Country C reached 70 percent and Country A 54 percent, whereas Country B climbed to 31 percent and Country D to 18 percent.

The final decade brought the largest gains. Country A rose to 91 percent, almost matching Country C at 95 percent. Country B reached 78 percent, an increase of 47 points, and Country D grew from 18 to 60 percent, the biggest proportional jump, although it still trailed the other three nations.`;

const PTE_SWT_PASSAGE = `Urban planners have long argued that green space is not a luxury but a basic part of city infrastructure. Parks lower summer temperatures by shading pavement and releasing moisture, which can reduce the heat island effect by several degrees. They also absorb rainwater, easing pressure on drains during storms. Beyond these physical benefits, studies link regular access to green space with lower stress, better sleep and higher levels of physical activity among residents.

However, the benefits are not evenly shared. Wealthier districts tend to have larger and better maintained parks, while dense, low-income neighbourhoods often have almost none. Land in these areas is expensive and competing demands for housing leave little room. Some cities have responded by converting vacant lots, planting street trees and opening school playgrounds to the public outside teaching hours. Evidence suggests that even small pocket parks can improve wellbeing, but only if they are safe, clean and within a short walk of people's homes.`;

const PTE_SWT_SUMMARY = `Urban green space cools cities, manages rainwater and improves residents' health, but because wealthier districts have far more of it, planners are turning vacant lots, street trees and school grounds into small, safe, nearby parks for poorer neighbourhoods.`;

const PTE_ESSAY = `Some people argue that public transport should be free for all passengers, while others believe that users should continue to pay for it. This essay will argue that free public transport is a worthwhile goal, although it needs careful funding.

The strongest argument for free fares is environmental. When buses and trains cost nothing, more commuters leave their cars at home, which reduces traffic jams and exhaust fumes. The city of Tallinn in Estonia introduced free travel for residents in 2013, and although the effect on car use was modest, the policy increased the number of journeys made by people on low incomes. In addition, free transport removes a financial barrier for students, elderly people and job seekers, who often cannot afford the fares.

Nevertheless, there are real costs to consider. Fares usually pay for a large share of operating budgets, so governments would have to find that money elsewhere, either through higher taxes or by cutting other services. If funding is not secure, the quality of the service may decline, with older vehicles, fewer routes and longer waiting times. Passengers might then return to their cars, and the policy would fail.

A sensible compromise would be to make transport free for the groups who need it most, such as pensioners and children, and to keep fares low and capped for everyone else. Revenue from congestion charges or parking fees could pay for the difference.

In conclusion, free public transport can deliver social and environmental benefits, but only when it is supported by stable funding and good service. Targeted free travel is therefore a more realistic first step than a universal scheme.`;

const TOEFL_DISCUSSION = {
  question: `Your professor is teaching a class on education. Write a post responding to the professor's question.

Professor Diaz: Many schools are considering moving to a four-day school week with longer days. Supporters say it saves money and gives students more rest, while critics worry about attention and childcare. Do you think schools should adopt a four-day week? Why or why not?

Priya: I support it. A day off lets students catch up on sleep and homework, and schools save on transport and energy. Teachers could also use that day for planning.

Marcus: I disagree. Younger children cannot concentrate for such long days, and many parents work on that fifth day and would have nobody to look after their kids.`,
  answer: `I agree with Priya that a four-day week is worth trying, but Marcus raises a fair concern that schools must answer. My own experience supports the benefits. In my last year of high school we had a shorter Friday, and I used the free afternoon to finish projects, so I arrived on Monday less tired and more focused.

Marcus is right that young children struggle with long days, so I would suggest that elementary schools keep short breaks, outdoor play and lighter lessons in the afternoon. The childcare problem is harder, yet some districts already offer low-cost supervised activities on the fifth day, paid for by the money saved on buses and heating. With those supports, a four-day week can help students rest while keeping learning time the same.`,
};

const TOEFL_EMAIL = {
  question: `You recently joined a local community garden. The coordinator, Ms. Reyes, has announced that the weekend watering schedule is full, but you want to help.

Write an email to Ms. Reyes. In your email, do the following:
- Introduce yourself and explain why you are writing.
- Suggest a different way you could help the garden.
- Ask one question about the tools or training you would need.`,
  answer: `Dear Ms. Reyes,

My name is Daniel Kim, and I joined the community garden last week. I am writing because I saw that the weekend watering schedule is full, but I would still like to contribute.

Since I work in an office on weekdays, I could help on Saturday mornings by pulling weeds and preparing new beds before the watering begins. I have also designed small posters before, so I could make signs that show which plants are growing in each bed.

Could you tell me whether I should bring my own gloves and tools, or if the garden provides them? I would also appreciate it if someone could show me the correct way to handle the compost.

Thank you for your time. I look forward to working with everyone.

Best regards,
Daniel Kim`,
};

const TOEIC_EMAIL = {
  question: `Directions: Read the email below. Respond to the email as if you work at Brightway Office Supplies. In your response, ask at least TWO questions and make ONE request.

From: Laura Chen, Office Manager, Harbor Dental
Subject: Delayed order

I ordered 20 boxes of printer paper two weeks ago, but they have not arrived. Our clinic is nearly out of paper. Can you tell me what happened and when I can expect the delivery?`,
  answer: `Dear Ms. Chen,

Thank you for contacting Brightway Office Supplies, and please accept my apology for the delay with your order of printer paper. I understand that this is a problem for your clinic.

I have checked our records, and your boxes were held at our warehouse because one item was out of stock. Could you please confirm your delivery address so that I can make sure it is correct? Also, would you like us to send the boxes in two shipments so that part of your order arrives sooner?

In the meantime, I would be grateful if you could reply by tomorrow morning with your preference. We will then arrange delivery within two business days at no extra charge.

Sincerely,
Tom Alvarez
Brightway Office Supplies`,
};

const TOEIC_ESSAY = {
  question: `Directions: Read the question below. You have 30 minutes to plan, write and revise your response. Typically, an effective response will contain a minimum of 300 words.

Question: Do you agree or disagree with the following statement? Companies should allow their employees to work from home whenever they want. Use specific reasons and examples to support your opinion.`,
  answer: `I partly agree that companies should let employees work from home, but I do not think they should be able to do so whenever they want. Remote work offers real benefits, yet it works best when it is organised carefully.

First, working from home saves time and money. My cousin used to spend two hours every day travelling to a bank in the city centre. When her manager allowed her to work at home three days a week, she gained six hours, which she used to exercise and cook proper meals. She also spent less on fuel and lunches. As a result, she told me that she felt healthier and more motivated, and her manager said her reports were completed faster than before.

Second, flexible work can help companies keep good staff. Many talented people, especially parents of young children, will leave a job that demands a fixed office schedule. A company that offers remote days can keep these employees and also attract new ones from other cities. This reduces the cost of hiring and training, which can be considerable.

However, there are important reasons why employees should not decide entirely for themselves. Some jobs, such as customer service in a shop or laboratory research, cannot be done from a kitchen table. Even in office roles, teams need time together to share ideas quickly and to build trust. When I started my first job, I learned more in a week of sitting beside experienced colleagues than I could have learned in a month of video calls. If everyone stays at home, new employees may feel isolated and managers may find it harder to guide them.

For these reasons, I believe the best policy is a clear agreement between a company and its staff. For example, a team could meet in the office on two fixed days for planning and training, and work remotely on the other days. Employees who show that they are productive could be given more freedom.

In conclusion, remote work brings savings, flexibility and loyalty, but total freedom would harm teamwork and some types of work. A balanced policy protects the advantages of both approaches.`,
};

const CASES = [
  {
    id: 'ielts-t2',
    mode: 'IELTS', track: 'academic', part: '2',
    targetScore: '7.0',
    question: 'Some people believe university education should be free. Others think students should pay. Discuss both views and give your own opinion.',
    answer: IELTS_T2,
  },
  {
    id: 'ielts-t1',
    mode: 'IELTS', track: 'academic', part: '1',
    targetScore: '7.0',
    question: `The table shows the percentage of households with internet access in four countries in 2000, 2010 and 2020. Summarise the information by selecting and reporting the main features, and make comparisons where relevant.\n\nCountry | 2000 | 2010 | 2020\nA | 12 | 54 | 91\nB | 5 | 31 | 78\nC | 30 | 70 | 95\nD | 2 | 18 | 60`,
    answer: IELTS_T1,
  },
  {
    id: 'pte-swt',
    mode: 'PTE', track: 'academic', part: '1',
    targetScore: '65',
    question: `Read the passage below and summarize it using one sentence. Type your response in the box at the bottom of the screen. You have 10 minutes to finish this task. Your response will be judged on the quality of your writing and on how well your response presents the key points in the passage.\n\n${PTE_SWT_PASSAGE}`,
    answer: PTE_SWT_SUMMARY,
  },
  {
    id: 'pte-essay',
    mode: 'PTE', track: 'academic', part: '2',
    targetScore: '65',
    question: 'Some people think that public transport should be free for everyone. Others think passengers should pay. Discuss both views and give your own opinion. Write 200 to 300 words.',
    answer: PTE_ESSAY,
  },
  {
    id: 'toefl-discussion',
    mode: 'TOEFL', track: 'ibt', part: '3',
    targetScore: '5',
    ...TOEFL_DISCUSSION,
  },
  {
    id: 'toefl-email',
    mode: 'TOEFL', track: 'ibt', part: '2',
    targetScore: '5',
    ...TOEFL_EMAIL,
  },
  {
    id: 'toeic-email',
    mode: 'TOEIC', track: 'writing', part: '2',
    targetScore: '4',
    ...TOEIC_EMAIL,
  },
  {
    id: 'toeic-essay',
    mode: 'TOEIC', track: 'writing', part: '3',
    targetScore: '5',
    ...TOEIC_ESSAY,
  },
];

module.exports = { CASES };
