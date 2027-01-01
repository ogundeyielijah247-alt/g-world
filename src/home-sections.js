import { icon } from './icons.js';
import { paths } from './academy/pathways.js';

/* Home-page sections. The 2027 professional pathways replaced the earlier three-faculty
   catalogue, so the home page now introduces the pathways and the workspace that holds
   the video classroom, mentor directory, laboratory, AI toolkit, library and career office. */

const featuredPathwayIds = ['data', 'finance', 'development', 'project', 'ai', 'marketing'];

const featuredPathways = () =>
  featuredPathwayIds.map(id => paths.find(pathway => pathway.id === id)).filter(Boolean);

export function pathwayCards(ids = featuredPathwayIds) {
  return ids.map(id => paths.find(pathway => pathway.id === id)).filter(Boolean).map(pathway => `
    <article class="pathway-card" data-pathway="${pathway.id}">
      <div class="pathway-card-top"><span class="pathway-code">${pathway.code}</span><span class="pathway-count">${pathway.modules.length} modules</span></div>
      <h3>${pathway.name}</h3>
      <p>${pathway.desc}</p>
      <button class="text-action" type="button" data-a="path-${pathway.id}">Open pathway ${icon('arrow')}</button>
    </article>`).join('');
}

export function pathwaySection() {
  return `<section class="home-pathways" aria-labelledby="pathway-heading">
    <div class="catalogue-heading">
      <div><div class="eyebrow">2027 PROFESSIONAL PATHWAYS</div><h2 id="pathway-heading">Twenty-two pathways. One clear method.</h2><p>Data, finance, development, technology, creative production, business and human skills — each pathway carries structured lessons, practical work and knowledge checks.</p></div>
      <button class="secondary" type="button" data-a="paths">View all ${paths.length} pathways ${icon('arrow')}</button>
    </div>
    <div class="pathway-card-grid">${pathwayCards()}</div>
    <p class="pathway-note">Every pathway lives in your learning workspace, where progress, quizzes, laboratory projects and certificates are recorded against your G WORLD account.</p>
  </section>`;
}

export function subjectSection() {
  const areas = [
    ['videos', 'spark', 'Video classroom', 'Follow verified provider courses that match each written module, then prove the skill with a practical capstone.'],
    ['mentors', 'cap', 'Mentor directory', 'Study the practitioners who teach this work in public. Every profile links only to channels that could be identified.'],
    ['labs', 'spreadsheet', 'Practical laboratory', 'Eight portfolio projects — from SME sales intelligence to automated workflows — with starter data you can download.'],
    ['ai', 'code', 'AI toolkit', 'Learn ChatGPT, Copilot, NotebookLM and automation tools responsibly, with verification built into every lesson.']
  ];
  return `<section class="subject-band"><div class="subject-layout"><div class="subject-intro"><div class="eyebrow">KNOWLEDGE WITH DIRECTION</div><h2>Build the skills.<br>Understand the possibilities.</h2><p>Learning is more useful when you know where to begin. Choose a professional pathway, then use the workspace to learn, practise and apply it.</p><p class="subject-note">Start with a pathway. Take time to understand. Then put your knowledge into practice.</p><button class="primary" type="button" data-a="learning">Open my workspace ${icon('arrow')}</button></div><div class="subject-cards">${areas.map(([action, glyph, title, text]) => `<article>${icon(glyph)}<h3>${title}</h3><p>${text}</p><button class="text-action" type="button" data-a="${action}" aria-label="Explore ${title}">Explore ${icon('arrow')}</button></article>`).join('')}</div></div></section>`;
}

export function learningInvitation() {
  return `<section class="learning-invitation"><div class="invitation-inner"><div><div class="eyebrow">YOUR NEXT STEP STARTS HERE</div><h2>Make your next chapter<br>a learning chapter.</h2><p>Twenty-two professional pathways. A mentor directory, video classroom and laboratory beside every module.</p><div class="invitation-actions"><button class="primary" type="button" data-a="paths">Choose a pathway ${icon('arrow')}</button><button class="hero-secondary" type="button" data-a="roadmap">See the 2027 roadmap</button></div></div><aside class="learning-plan"><span class="plan-icon">${icon('book')}</span><h3>A simple plan to get started</h3><ol><li>Choose one professional pathway.</li><li>Work through the written modules and knowledge checks.</li><li>Complete the laboratory project and video capstone.</li></ol><button class="text-action" type="button" data-a="support">Need help choosing? ${icon('arrow')}</button></aside></div></section>`;
}

export function accessSection(price) {
  return `<section class="home-access" aria-labelledby="access-heading"><div class="centered-heading"><div class="eyebrow">CLEAR LEARNING OPTIONS</div><h2 id="access-heading">Choose your next step.<br>Know what it includes.</h2><p>Explore the pathways and the workspace first. Review the details before choosing paid course access.</p></div><div class="access-grid"><article><span class="access-label">EXPLORE</span>${icon('compass')}<h3>Find your direction</h3><div class="access-price">Free <small>workspace &amp; roadmaps</small></div><ul><li>Browse all ${paths.length} pathways</li><li>Review module topics and lessons</li><li>Use the library and mentor directory</li></ul><button class="secondary" type="button" data-a="paths">Browse pathways</button></article><article class="access-featured"><span class="access-label">COURSE ACCESS</span>${icon('book')}<h3>Take the next step</h3><div class="access-price" data-home-price>${price}<small>one-time payment, approval required</small></div><ul><li>Choose a pathway before paying</li><li>Confirm availability with support</li><li>Manual transfer, with admin approval</li></ul><button class="primary" type="button" data-a="payment">Request course access</button><p class="access-disclaimer">Roadmap previews are clearly labelled. Payment does not unlock unpublished content.</p></article><article><span class="access-label">GUIDANCE</span>${icon('chat')}<h3>Don't learn alone</h3><div class="access-price">Ask us <small>G WORLD support</small></div><ul><li>Help choosing a pathway</li><li>Account and payment questions</li><li>Technical support requests</li></ul><button class="secondary" type="button" data-a="support">Contact the team</button></article></div></section>`;
}

export function approachSection() {
  return `<section class="approach-band"><div class="approach-layout"><div><div class="eyebrow">THE G WORLD APPROACH</div><h2>Good learning starts<br>with understanding.</h2><p>Not just more information. A clearer way to connect ideas, practise deliberately and make progress at your own pace.</p><button class="text-action" type="button" data-a="academic">Explore study guidance ${icon('arrow')}</button></div><article><span class="approach-number">01</span><h3>Understand before you rush.</h3><p>Break a topic into smaller questions. Explain what you know in your own words, then return to the ideas that still need attention.</p><span class="approach-caption">A practical study principle</span></article><article><span class="approach-number">02</span><h3>Make practice a habit.</h3><p>Give each study session a clear purpose. Use notes, questions and small projects to connect new knowledge to something you can do.</p><span class="approach-caption">A practical study principle</span></article></div></section>`;
}

export function resourceSection() {
  return `<section class="home-resources" aria-labelledby="resource-heading"><div class="centered-heading"><div class="eyebrow">FROM THE LEARNING WORKSPACE</div><h2 id="resource-heading">A little guidance.<br>A better place to start.</h2></div><div class="resource-stories"><article class="story-featured"><img src="/assets/sections/python.webp" alt="Hands practising programming on a laptop beside a notebook" width="700" height="400" loading="lazy" decoding="async"><div class="story-body"><span>MENTOR DIRECTORY · PROFESSIONAL GROWTH</span><h3>Learn from the people doing the work.</h3><p>The mentor directory groups practising educators by pathway, with the public channels that could be identified for each one.</p><button class="text-action" type="button" data-a="mentors">Explore the mentor directory ${icon('arrow')}</button></div></article><div class="story-stack"><article><img src="/assets/sections/study.webp" alt="An organised study planner with notes, a pencil and a cup of tea" width="350" height="240" loading="lazy" decoding="async"><div class="story-body"><span>ACADEMIC RESOURCES</span><h3>Build a study routine that works for you.</h3><button class="text-action" type="button" data-a="academic">Explore study habits ${icon('arrow')}</button></div></article><article><img src="/assets/sections/project.webp" alt="A researcher writing notes beside reference books and academic papers" width="350" height="240" loading="lazy" decoding="async"><div class="story-body"><span>PROJECT WRITER</span><h3>Understand your topic before you write.</h3><button class="text-action" type="button" data-a="project-writer">Explore project guidance ${icon('arrow')}</button></div></article></div></div></section>`;
}

export function homeFooter() {
  return `<footer class="learning-footer"><div class="footer-support"><div><h2>Still need a little <span>guidance?</span></h2><p>The G WORLD team can help you find your next step.</p></div><button class="primary" type="button" data-a="support">Contact support ${icon('arrow')}</button></div><div class="footer-columns"><div class="footer-about"><img src="/assets/gworld-icon.png" alt="" width="42" height="42"><strong>G WORLD</strong><p>Discover What You Need to Know. A place for useful knowledge, practical skills and purposeful growth.</p></div><div><h3>Explore</h3><button data-a="paths">Learning paths</button><button data-a="videos">Video classroom</button><button data-a="jamb">JAMB</button><button data-a="work-ready">Work Ready</button></div><div><h3>Resources</h3><button data-a="academic">Academic Resources</button><button data-a="library">Knowledge library</button><button data-a="project-writer">Project Writer</button><button data-a="opportunities">Opportunities</button></div><div><h3>Here to help</h3><p>Questions about your account, learning access or payments?</p><button data-a="support">Talk to the G WORLD team ${icon('arrow')}</button><small>Your member ID stays with you.</small></div></div><div class="footer-bottom"><span>G WORLD · Learn with purpose.</span><button data-a="home">Back to your learning home ↑</button></div></footer>`;
}
