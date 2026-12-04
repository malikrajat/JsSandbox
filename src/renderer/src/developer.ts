export interface DeveloperReference {
  quote: string
  name: string
  role: string
}

export interface DeveloperService {
  title: string
  description: string
}

export const DEVELOPER = {
  name: 'Rajat Malik',
  headline: 'Frontend architect & engineering lead',
  role: 'Senior Lead Software Engineer at Siemens',
  location: 'Gurgaon, Haryana, India',
  availability: 'Open to senior / lead frontend roles',
  email: 'contact@rajatmalik.dev',
  website: 'https://rajatmalik.dev/',
  resume: 'https://rajatmalik.dev/assets/Rajat-JS-React-Angular.pdf',
  photo: './rajat-malik.jpg',
  bio: 'I turn complex enterprise problems into fast, accessible products people actually enjoy using — and I lead the teams that ship them.',
  intro:
    'Frontend architect and lead engineer with 15+ years building large-scale web products for enterprise, energy, telecom and fintech teams — the last 6+ years at Siemens, following earlier roles at Siemens Energy and HCL.',
  focus:
    'I own the technical direction — architecture, performance, accessibility, testing and release quality — and stay hands-on in the code that delivers it.',
  nextRole:
    'A senior or lead frontend role where engineering quality and delivery speed genuinely matter, and the team values clear technical direction. Remote, hybrid or on-site.',
  responseTime: 'Usually within one business day',
  stats: [
    { value: '15+', label: 'years shipping products' },
    { value: '6+', label: 'years at Siemens' },
    { value: '30+', label: 'open-source projects' },
    { value: '150+', label: 'technical articles' }
  ],
  services: [
    {
      title: 'Frontend architecture',
      description:
        'Platform and module boundaries, micro-frontends and technical direction teams can ship independently.'
    },
    {
      title: 'Web performance',
      description:
        'Core Web Vitals, profiling and rendering strategy — measured before and after, not guessed.'
    },
    {
      title: 'Design systems',
      description:
        'Scalable, accessible component foundations with the governance to keep them healthy.'
    },
    {
      title: 'Modernization',
      description:
        'Moving legacy Angular and React applications forward safely, without stalling delivery.'
    },
    {
      title: 'Quality engineering',
      description:
        'Pragmatic unit, integration and end-to-end testing that reduces release risk.'
    },
    {
      title: 'Technical leadership',
      description:
        'Mentoring, code review and delivery practice that raises the bar for the whole team.'
    }
  ],
  roleFit: [
    ['Role fit', 'Lead Frontend Engineer, Frontend Architect or Staff-level product engineer'],
    ['Core stack', 'Angular, React, TypeScript, design systems and micro-frontends'],
    ['Open to', 'Full-time senior and lead roles — remote, hybrid or on-site'],
    ['Response', 'Usually within one business day']
  ],
  links: [
    { label: 'Portfolio', detail: 'rajatmalik.dev', url: 'https://rajatmalik.dev/' },
    {
      label: 'LinkedIn',
      detail: 'in/errajatmalik',
      url: 'https://www.linkedin.com/in/errajatmalik/'
    },
    { label: 'GitHub', detail: 'malikrajat', url: 'https://github.com/malikrajat' },
    {
      label: 'Resume',
      detail: 'Rajat-JS-React-Angular.pdf',
      url: 'https://rajatmalik.dev/assets/Rajat-JS-React-Angular.pdf'
    },
    {
      label: 'Medium',
      detail: '@codewithrajat',
      url: 'https://medium.com/@codewithrajat'
    },
    {
      label: 'X / Twitter',
      detail: '@er_rajatmalik',
      url: 'https://twitter.com/er_rajatmalik'
    }
  ],
  references: [
    {
      name: 'Thomas Kocher',
      role: 'Product Manager',
      quote:
        'What truly sets Rajat apart is his innovative problem-solving mindset. He fearlessly tackles complex challenges head-on, demonstrating a remarkable ability to devise creative solutions. Even in challenging circumstances, Rajat remains remarkably calm and dependable.'
    },
    {
      name: 'Suraj Vernekar',
      role: 'Product Owner',
      quote:
        'Rajat’s ability to excel in multiple roles — lead, architect and developer — while meeting tight deadlines is truly unmatched. His exceptional leadership significantly boosted the team’s productivity. With his belief that “nothing is impossible,” Rajat is a unique and invaluable asset to any organization.'
    },
    {
      name: 'Pankaj Arora',
      role: 'Product Manager',
      quote:
        'Rajat is one of the most mature and bright team members I have ever come across. His expertise spans frontend development, JavaScript, React, Angular, performance optimization, and micro-frontends. Rajat is an outstanding, no-nonsense professional and a valuable colleague.'
    },
    {
      name: 'Ruchika Mahajan',
      role: 'Project Manager',
      quote:
        'Rajat was one of my star performers on the project. His agility and speed helped us complete a significant number of deliverables well ahead of time, providing ample time for testing and improving quality. It was an absolute pleasure managing someone like you.'
    }
  ] as DeveloperReference[]
}
