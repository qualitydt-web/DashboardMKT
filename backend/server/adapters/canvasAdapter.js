async function fetchCanvasPaginated(initialUrl, token, timeoutMs = 25000) {
  const results = [];
  let url = initialUrl;
  let pages = 0;

  while (url && pages < 40) {
    pages += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Canvas HTTP ${res.status}: ${text.slice(0, 150)}`);
      }
      const data = await res.json();
      if (Array.isArray(data)) results.push(...data);

      const linkHdr = res.headers.get('link') || res.headers.get('Link') || '';
      let nextUrl = null;
      for (const part of linkHdr.split(',')) {
        if (part.includes('rel="next"')) {
          const s = part.indexOf('<');
          const e = part.indexOf('>');
          if (s !== -1 && e !== -1) nextUrl = part.slice(s + 1, e);
          break;
        }
      }
      url = nextUrl;
    } finally {
      clearTimeout(timer);
    }
  }
  return results;
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pickBestCanvasCourse(courses, sigla, ciclo, sesion) {
  const sig = String(sigla || '').trim().toUpperCase();
  const cic = String(ciclo || '').trim().toUpperCase();
  const ses = String(sesion || '').trim().toUpperCase();
  if (!sig || !cic || !ses) return null;

  const prefix = `${cic}${ses}`;
  const pat = new RegExp(`-${escapeRegExp(sig)}-${escapeRegExp(cic)}-${escapeRegExp(ses)}(?:-|$)`, 'i');

  let matches = courses.filter(
    c => pat.test(String(c.name || '')) || pat.test(String(c.course_code || ''))
  );

  if (!matches.length) {
    matches = courses.filter(c => {
      const sis = String(c.sis_course_id || '').toUpperCase();
      const nm = String(c.name || '').toUpperCase();
      const cd = String(c.course_code || '').toUpperCase();
      return sis.startsWith(prefix) && (nm.includes(sig) || cd.includes(sig));
    });
  }

  if (!matches.length) {
    matches = courses.filter(c => String(c.sis_course_id || '').toUpperCase().startsWith(prefix));
  }

  if (!matches.length) return null;

  const isAux = name => {
    const low = String(name || '').toLowerCase();
    return ['semana informativa', 'taller de inducción', 'taller de induccion', 'inducción', 'tutoría', 'tutoria'].some(w =>
      low.includes(w)
    );
  };

  matches.sort((a, b) => {
    const avA = a.workflow_state === 'available' ? 0 : 1;
    const avB = b.workflow_state === 'available' ? 0 : 1;
    if (avA !== avB) return avA - avB;
    const auxA = isAux(a.name) ? 1 : 0;
    const auxB = isAux(b.name) ? 1 : 0;
    if (auxA !== auxB) return auxA - auxB;
    return Number(a.id || 0) - Number(b.id || 0);
  });

  return matches[0];
}

async function runWithConcurrency(items, limit, worker) {
  const out = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      out[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return out;
}

export async function fetchCanvasEnrollments({ baseUrl, token, year = 2026, cohorts = [] }) {
  if (!token) {
    throw new Error('Token de Canvas no configurado.');
  }
  const cleanBase = String(baseUrl || 'https://institutoparalacalidad.instructure.com').replace(/\/+$/, '');
  const yrShort = String(year).slice(-2);

  const courses = await fetchCanvasPaginated(
    `${cleanBase}/api/v1/accounts/self/courses?search_term=${encodeURIComponent(yrShort)}&per_page=100`
  );

  // Filtrar cohortes a consultar (evita consultar Maestrías compartidas como si fueran cursos individuales)
  const targets = [];
  for (const c of cohorts) {
    const isMaestria = String(c.tipo || '').toUpperCase().includes('MAESTR');
    if (isMaestria) continue;
    const match = pickBestCanvasCourse(courses, c.siglas, c.ciclo, c.sesion);
    if (match) {
      targets.push({ cohort: c, course: match });
    }
  }

  const enrollmentsByCode = {};
  await runWithConcurrency(targets, 8, async ({ cohort, course }) => {
    try {
      const enr = await fetchCanvasPaginated(
        `${cleanBase}/api/v1/courses/${course.id}/enrollments?per_page=100`
      );
      const uniqueStudents = new Set();
      for (const e of enr) {
        const role = String(e.role || '').trim().toUpperCase();
        const st = String(e.enrollment_state || '').trim().toLowerCase();
        if (role === 'ESTUDIANTE CALIDAD' && (st === 'active' || st === 'completed')) {
          uniqueStudents.add(e.user_id);
        }
      }
      enrollmentsByCode[cohort.codificacion] = {
        count: uniqueStudents.size,
        sisCourseId: course.sis_course_id || '',
        courseName: course.name || '',
        courseId: course.id
      };
    } catch {
      // Si un curso falla puntual, mantener dato de respaldo sin tumbar toda la corrida
    }
  });

  return {
    year: Number(year) || 2026,
    fetchedAt: new Date().toISOString(),
    totalCoursesScanned: courses.length,
    matchedCohorts: Object.keys(enrollmentsByCode).length,
    enrollmentsByCode
  };
}
