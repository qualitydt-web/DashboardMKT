const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

function safeNum(v) {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

export function extractMetaLeads(actions = [], campaignName = '') {
  if (!Array.isArray(actions) || !actions.length) return 0;
  const byType = new Map();
  for (const a of actions) {
    if (a?.action_type) {
      byType.set(a.action_type, safeNum(a.value));
    }
  }
  const isWsp = /wsp|whatsapp|^w-/i.test(String(campaignName || ''));
  const priority = isWsp
    ? [
        'onsite_conversion.messaging_conversation_started_7d',
        'lead',
        'onsite_conversion.lead_grouped',
        'offsite_conversion.fb_pixel_lead'
      ]
    : [
        'lead',
        'onsite_conversion.lead_grouped',
        'offsite_conversion.fb_pixel_lead',
        'onsite_conversion.messaging_conversation_started_7d'
      ];

  for (const key of priority) {
    if (byType.has(key) && byType.get(key) > 0) {
      return Math.round(byType.get(key));
    }
  }
  return 0;
}

async function fetchJsonWithTimeout(url, timeoutMs = 65000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) {
      const msg = json?.error?.message || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPaginated(initialUrl, maxPages = 15) {
  const rows = [];
  let url = initialUrl;
  let page = 0;
  while (url && page < maxPages) {
    page += 1;
    const json = await fetchJsonWithTimeout(url);
    if (Array.isArray(json.data)) {
      rows.push(...json.data);
    }
    url = json.paging?.next || null;
  }
  return rows;
}

function buildInsightsUrl(accountId, accessToken, params) {
  const qs = new URLSearchParams({
    ...params,
    access_token: accessToken
  });
  return `${GRAPH_BASE}/${accountId}/insights?${qs.toString()}`;
}

export async function fetchMetaAdsSnapshot({ accessToken, adAccountId = 'act_107291436391980', year = 2026 }) {
  if (!accessToken) {
    throw new Error('Token de Meta Ads no configurado.');
  }
  const acct = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
  const yr = Number(year) || 2026;
  const timeRange = JSON.stringify({ since: `${yr}-01-01`, until: `${yr}-12-31` });

  const tasks = [
    // 0. Annual campaign insights
    fetchPaginated(
      buildInsightsUrl(acct, accessToken, {
        level: 'campaign',
        fields: 'campaign_id,campaign_name,spend,reach,impressions,frequency,clicks,ctr,cpc,cpm,actions,cost_per_action_type',
        time_range: timeRange,
        limit: '500'
      })
    ),
    // 1. Monthly campaign insights (H1 + H2 sin reach para evitar timeout de Meta Graph en agregación anual)
    (async () => {
      const h1Range = JSON.stringify({ since: `${yr}-01-01`, until: `${yr}-06-30` });
      const h2Range = JSON.stringify({ since: `${yr}-07-01`, until: `${yr}-12-31` });
      const mFields = 'campaign_id,campaign_name,spend,impressions,clicks,actions';
      const [r1, r2] = await Promise.all([
        fetchPaginated(buildInsightsUrl(acct, accessToken, { level: 'campaign', time_increment: 'monthly', fields: mFields, time_range: h1Range, limit: '500' }), 15),
        fetchPaginated(buildInsightsUrl(acct, accessToken, { level: 'campaign', time_increment: 'monthly', fields: mFields, time_range: h2Range, limit: '500' }), 15)
      ]);
      return [...r1, ...r2];
    })(),
    // 2. Campaigns inventory
    fetchPaginated(
      `${GRAPH_BASE}/${acct}/campaigns?${new URLSearchParams({
        fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget,budget_remaining,start_time,stop_time',
        limit: '250',
        access_token: accessToken
      }).toString()}`
    ),
    // 3. Platform & position breakdown
    fetchPaginated(
      buildInsightsUrl(acct, accessToken, {
        level: 'account',
        breakdowns: 'publisher_platform,platform_position',
        fields: 'spend,reach,impressions,clicks,ctr,cpc,cpm,actions',
        time_range: timeRange,
        limit: '200'
      }),
      4
    ),
    // 4. Age & Gender breakdown
    fetchPaginated(
      buildInsightsUrl(acct, accessToken, {
        level: 'account',
        breakdowns: 'age,gender',
        fields: 'spend,reach,impressions,clicks,ctr,actions',
        time_range: timeRange,
        limit: '200'
      }),
      4
    ),
    // 5. Region breakdown
    fetchPaginated(
      buildInsightsUrl(acct, accessToken, {
        level: 'account',
        breakdowns: 'region',
        fields: 'spend,reach,impressions,clicks,ctr,actions',
        time_range: timeRange,
        limit: '100'
      }),
      3
    ),
    // 6. Ads + creatives
    fetchPaginated(
      `${GRAPH_BASE}/${acct}/ads?${new URLSearchParams({
        fields: 'id,name,adset_id,campaign_id,effective_status,creative{id,name,title,body,thumbnail_url}',
        limit: '150',
        access_token: accessToken
      }).toString()}`,
      4
    ),
    // 7. Ad-level insights
    fetchPaginated(
      buildInsightsUrl(acct, accessToken, {
        level: 'ad',
        fields: 'ad_id,ad_name,campaign_name,spend,impressions,clicks,ctr,actions',
        time_range: timeRange,
        limit: '500'
      }),
      8
    ),
    // 8. Activities audit log
    fetchPaginated(
      `${GRAPH_BASE}/${acct}/activities?${new URLSearchParams({
        fields: 'event_type,event_time,actor_name,object_name,extra_data',
        limit: '60',
        access_token: accessToken
      }).toString()}`,
      1
    )
  ];

  const settled = await Promise.allSettled(tasks);
  if (settled[0].status === 'rejected' && settled[1].status === 'rejected') {
    throw new Error(`Meta Ads API error: ${settled[0].reason?.message || 'Error desconocido'}`);
  }

  const val = idx => (settled[idx].status === 'fulfilled' ? settled[idx].value : []);
  const warnings = settled
    .map((res, idx) => (res.status === 'rejected' ? `Endpoint #${idx}: ${res.reason?.message}` : null))
    .filter(Boolean);

  const rawCampaignInsights = val(0);
  const rawMonthlyInsights = val(1);
  const rawCampaigns = val(2);
  const rawPlatform = val(3);
  const rawDemo = val(4);
  const rawRegions = val(5);
  const rawAds = val(6);
  const rawAdInsights = val(7);
  const rawActivities = val(8);

  const campaignMetaMap = new Map(
    rawCampaigns.map(c => [
      c.id,
      {
        id: c.id,
        name: c.name,
        status: c.status,
        effectiveStatus: c.effective_status,
        objective: c.objective,
        dailyBudget: c.daily_budget ? safeNum(c.daily_budget) / 100 : 0,
        lifetimeBudget: c.lifetime_budget ? safeNum(c.lifetime_budget) / 100 : 0,
        budgetRemaining: c.budget_remaining ? safeNum(c.budget_remaining) / 100 : 0,
        startTime: c.start_time || null,
        stopTime: c.stop_time || null
      }
    ])
  );

  const campaignInsights = rawCampaignInsights.map(row => {
    const leads = extractMetaLeads(row.actions, row.campaign_name);
    const spend = safeNum(row.spend);
    const metaInfo = campaignMetaMap.get(row.campaign_id);
    return {
      campaignId: row.campaign_id,
      campaignName: String(row.campaign_name || '').trim(),
      spend,
      reach: safeNum(row.reach),
      impressions: safeNum(row.impressions),
      frequency: safeNum(row.frequency),
      clicks: safeNum(row.clicks),
      ctr: safeNum(row.ctr),
      cpc: safeNum(row.cpc),
      cpm: safeNum(row.cpm),
      leads,
      cpl: leads > 0 ? spend / leads : 0,
      effectiveStatus: metaInfo?.effectiveStatus || 'UNKNOWN',
      objective: metaInfo?.objective || '',
      dailyBudget: metaInfo?.dailyBudget || 0,
      lifetimeBudget: metaInfo?.lifetimeBudget || 0,
      budgetRemaining: metaInfo?.budgetRemaining || 0
    };
  });

  const monthlyInsights = rawMonthlyInsights.map(row => {
    const leads = extractMetaLeads(row.actions, row.campaign_name);
    const spend = safeNum(row.spend);
    return {
      campaignId: row.campaign_id,
      campaignName: String(row.campaign_name || '').trim(),
      dateStart: row.date_start,
      dateStop: row.date_stop,
      monthNum: row.date_start ? Number.parseInt(row.date_start.slice(5, 7), 10) : null,
      spend,
      reach: safeNum(row.reach),
      impressions: safeNum(row.impressions),
      frequency: safeNum(row.frequency),
      clicks: safeNum(row.clicks),
      ctr: safeNum(row.ctr),
      leads,
      cpl: leads > 0 ? spend / leads : 0
    };
  });

  const platformBreakdown = rawPlatform.map(row => {
    const leads = extractMetaLeads(row.actions);
    const spend = safeNum(row.spend);
    return {
      platform: row.publisher_platform || 'other',
      position: row.platform_position || 'unknown',
      spend,
      reach: safeNum(row.reach),
      impressions: safeNum(row.impressions),
      clicks: safeNum(row.clicks),
      ctr: safeNum(row.ctr),
      cpm: safeNum(row.cpm),
      leads,
      cpl: leads > 0 ? spend / leads : 0
    };
  });

  const demographicBreakdown = rawDemo.map(row => {
    const leads = extractMetaLeads(row.actions);
    const spend = safeNum(row.spend);
    return {
      age: row.age || 'unknown',
      gender: row.gender || 'unknown',
      spend,
      reach: safeNum(row.reach),
      impressions: safeNum(row.impressions),
      clicks: safeNum(row.clicks),
      ctr: safeNum(row.ctr),
      leads,
      cpl: leads > 0 ? spend / leads : 0
    };
  });

  const regionBreakdown = rawRegions
    .map(row => {
      const leads = extractMetaLeads(row.actions);
      const spend = safeNum(row.spend);
      return {
        region: row.region || 'Desconocida',
        spend,
        reach: safeNum(row.reach),
        impressions: safeNum(row.impressions),
        clicks: safeNum(row.clicks),
        ctr: safeNum(row.ctr),
        leads,
        cpl: leads > 0 ? spend / leads : 0
      };
    })
    .sort((a, b) => b.spend - a.spend);

  const adMetaMap = new Map(rawAds.map(a => [a.id, a]));
  const topCreatives = rawAdInsights
    .map(row => {
      const adObj = adMetaMap.get(row.ad_id);
      const creative = adObj?.creative || {};
      const leads = extractMetaLeads(row.actions, row.campaign_name);
      const spend = safeNum(row.spend);
      return {
        adId: row.ad_id,
        adName: row.ad_name,
        campaignName: row.campaign_name,
        effectiveStatus: adObj?.effective_status || 'UNKNOWN',
        title: creative.title || creative.name || row.ad_name,
        body: creative.body || '',
        thumbnailUrl: creative.thumbnail_url || '',
        spend,
        impressions: safeNum(row.impressions),
        clicks: safeNum(row.clicks),
        ctr: safeNum(row.ctr),
        leads,
        cpl: leads > 0 ? spend / leads : 0,
        qualityRanking: row.quality_ranking || '—',
        engagementRanking: row.engagement_rate_ranking || '—'
      };
    })
    .sort((a, b) => b.leads - a.leads || b.spend - a.spend)
    .slice(0, 60);

  const activities = rawActivities.map(a => ({
    eventType: a.event_type || '',
    eventTime: a.event_time || '',
    actorName: a.actor_name || 'Sistema',
    objectName: a.object_name || '',
    extraData: typeof a.extra_data === 'string' ? a.extra_data : JSON.stringify(a.extra_data || {})
  }));

  return {
    year: yr,
    fetchedAt: new Date().toISOString(),
    accountId: acct,
    campaignInsights,
    monthlyInsights,
    campaigns: Array.from(campaignMetaMap.values()),
    platformBreakdown,
    demographicBreakdown,
    regionBreakdown,
    topCreatives,
    activities,
    warnings
  };
}
