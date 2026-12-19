import { useTranslation } from 'react-i18next'
import {
  INCIDENT_BY_ID,
  KEEPSAKES,
  PERSONALITIES,
  getDominantPersonality,
  getGrowthProgress,
} from '../game/progression'
import { useGameStore } from '../game/store'
import type { KeepsakeId, PersonalityId } from '../game/types'

const TRAIT_COPY: Record<PersonalityId, string> = {
  gentle: 'Warm rituals and close care',
  playful: 'Games, movement, and surprise',
  curious: 'Discovery and thoughtful habits',
}

const titleCase = (value: string) => `${value[0].toUpperCase()}${value.slice(1)}`

export const GrowthStudio = () => {
  const { t } = useTranslation()
  const game = useGameStore()
  const personalityId = getDominantPersonality(game.personalityScores, game.personalityFocus)
  const personality = PERSONALITIES.find(({ id }) => id === personalityId) ?? PERSONALITIES[0]
  const growth = getGrowthProgress(game.growthPoints)
  const incident = game.activeIncident ? INCIDENT_BY_ID[game.activeIncident.id] : null
  const traitMaximum = Math.max(10, ...Object.values(game.personalityScores))
  const growthReady = Date.now() >= game.growthCooldownUntil
  const imprintTitle = growthReady ? t('CARE IMPRINT READY') : t('CARE IMPRINT RESTING')
  const imprintDescription = growthReady
    ? t('Your next care action can shape growth.')
    : t('Care still helps Mori while the next imprint gathers.')
  let nextStageName: string | null = null
  if (growth.stage.id === 'seedling') nextStageName = 'Bloom'
  if (growth.stage.id === 'bloom') nextStageName = 'Luminary'
  const stageProgressLabel = nextStageName
    ? `${t(growth.stage.name)} → ${t(nextStageName)}`
    : t('{{stage}} · COMPLETE', { stage: t(growth.stage.name) })
  const remainingGrowthLabel = nextStageName ? t('{{remaining}} TO GO', { remaining: growth.remaining }) : t('FULL GLOW')

  const itemState = (itemId: KeepsakeId) => {
    const owned = game.ownedItemIds.includes(itemId)
    const equipped = game.equippedWearable === itemId || game.equippedRoomItem === itemId
    return { owned, equipped }
  }

  return (
    <section className="growth-section" aria-labelledby="growth-title">
      <div className="growth-heading">
        <div>
          <p className="eyebrow">{t('LIVING EVOLUTION · LOCAL & PRIVATE')}</p>
          <h2 id="growth-title">{t('Mori’s Growth')}<br /><em>{t('Studio.')}</em></h2>
        </div>
        <p>{t('Every personality is a good path. Recent care gently changes which part of Mori shines brightest.')}</p>
      </div>

      <div className="growth-dashboard">
        <article className="identity-card">
          <div className="identity-mark" aria-hidden="true">{personality.glyph}</div>
          <div>
            <p className="eyebrow">{t('CURRENT FORM')}</p>
            <h3>{t(growth.stage.name)} · {t(personality.name)}</h3>
            <p>{t(personality.description)}</p>
          </div>
          <div className={`imprint-status ${growthReady ? 'ready' : ''}`}>
            <b>{imprintTitle}</b>
            <span>{imprintDescription}</span>
          </div>
          <div className="growth-meter-block">
            <div className="meter-label">
              <span>{stageProgressLabel}</span>
              <strong>{remainingGrowthLabel}</strong>
            </div>
            <div className="growth-track" role="meter" aria-label={t('{{stage}} growth progress', { stage: t(growth.stage.name) })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(growth.percent)}>
              <span style={{ width: `${growth.percent}%` }} />
            </div>
          </div>
          <div className="trait-list" aria-label={t('Mori\'s personality traits')}>
            {PERSONALITIES.map((trait) => {
              const value = game.personalityScores[trait.id]
              const traitName = t(trait.name)
              return (
                <div className="trait-row" key={trait.id}>
                  <span aria-hidden="true">{trait.glyph}</span>
                  <div><b>{traitName}</b><small>{t(TRAIT_COPY[trait.id])}</small></div>
                  <div className="trait-track" role="meter" aria-label={t('{{trait}} trait {{value}}', { trait: traitName, value: Math.round(value) })} aria-valuemin={1} aria-valuemax={traitMaximum} aria-valuenow={Math.round(value)}>
                    <span style={{ width: `${value / traitMaximum * 100}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
          <p className="migration-note">{t('Your Bond, memories, and Sparks stay safe. This personality path begins from a fair shared starting point.')}</p>
        </article>

        <div className="studio-side">
          {incident && (
            <article className={`incident-card incident-${game.mode}`} role="status" aria-live="polite">
              <span className="incident-glyph" aria-hidden="true">{incident.glyph}</span>
              <div>
                <p className="eyebrow">{t('POCKET INCIDENT · NEEDS YOU')}</p>
                <h3>{t(incident.title)}</h3>
                <p>{t(incident.story)}</p>
                <strong>{t('Try {{action}}.', { action: t(titleCase(incident.action)) })}</strong>
                <small>{game.mode === 'cozy' ? t('Cozy mode: Mori is safe, and the incident will wait.') : t('Classic mode: Mori’s health slowly fades until you help.')}</small>
              </div>
              <a href="#care-panel">{t('GO TO CARE ↑')}</a>
            </article>
          )}

          <article className="workshop-card">
            <div className="workshop-heading">
              <div><p className="eyebrow">{t('SPARK WORKSHOP')}</p><h3>{t('Earned keepsakes.')}</h3></div>
              <strong>✦ {game.sparks}</strong>
            </div>
            <p className="workshop-note">{t('Device themes stay free. Arcade Sparks unlock optional keepsakes for Mori and the room.')}</p>
            <div className="keepsake-grid">
              {KEEPSAKES.map((item) => {
                const { owned, equipped } = itemState(item.id)
                const shortfall = Math.max(0, item.cost - game.sparks)
                const itemName = t(item.name)
                return (
                  <article className={`keepsake-card ${equipped ? 'equipped' : ''}`} key={item.id}>
                    <span className="keepsake-glyph" aria-hidden="true">{item.glyph}</span>
                    <div className="keepsake-copy">
                      <small>{t('{{category}} · {{cost}} SPARKS', { category: t(item.category), cost: item.cost })}</small>
                      <h4>{itemName}</h4>
                      <p>{t(item.description)}</p>
                    </div>
                    {!owned ? (
                      <div className="keepsake-action">
                        <button disabled={shortfall > 0} onClick={() => game.purchaseKeepsake(item.id)}>{t('UNLOCK · {{cost}}', { cost: item.cost })}</button>
                        {shortfall > 0 && <span>{t('Need {{shortfall}} more Sparks', { shortfall })}</span>}
                      </div>
                    ) : (
                      <button
                        className="equip-button"
                        aria-pressed={equipped}
                        aria-label={equipped ? t('{{item}} is equipped; remove it', { item: itemName }) : t('{{item}} is owned; equip it', { item: itemName })}
                        onClick={() => game.toggleKeepsake(item.id)}
                      >
                        {equipped ? t('EQUIPPED · REMOVE') : t('OWNED · EQUIP')}
                      </button>
                    )}
                  </article>
                )
              })}
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}
