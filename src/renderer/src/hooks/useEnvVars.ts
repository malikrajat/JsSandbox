import { useCallback, useEffect, useMemo, useState } from 'react'
import type { EnvProfile, EnvVar } from '../types'
import { newId, readJson, writeJson } from '../lib/storage'
import { REDACTED } from '../lib/redact'

const ENV_KEY = 'jssandbox:env.v1'
const PROFILES_KEY = 'jssandbox:env-profiles.v1'

interface ProfilesState {
  profiles: EnvProfile[]
  activeProfileId: string
}

export interface ImportedProfileShape {
  name: string
  baseUrl: string
  vars: Array<{ key: string; value: string; enabled: boolean; secret: boolean }>
}

function normalizeEnvVar(value: unknown): EnvVar | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.key !== 'string') return null
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId(),
    key: raw.key.slice(0, 200),
    value: typeof raw.value === 'string' ? raw.value.slice(0, 16_384) : '',
    enabled: raw.enabled !== false,
    secret: raw.secret === true
  }
}

function normalizeProfile(value: unknown): EnvProfile | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || !raw.id) return null
  const vars = Array.isArray(raw.vars)
    ? raw.vars.map(normalizeEnvVar).filter((entry): entry is EnvVar => entry !== null)
    : []
  return {
    id: raw.id,
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 80)
        : 'Profile',
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl.slice(0, 2048) : '',
    vars
  }
}

function loadLegacyEnvVars(): EnvVar[] {
  const stored = readJson<unknown>(ENV_KEY, [])
  if (!Array.isArray(stored)) return []
  return stored.map(normalizeEnvVar).filter((value): value is EnvVar => value !== null)
}

function createDefaultProfile(vars: EnvVar[], name = 'Default'): EnvProfile {
  return { id: newId(), name, baseUrl: '', vars }
}

function loadProfiles(): ProfilesState {
  const stored = readJson<unknown>(PROFILES_KEY, null)
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    const raw = stored as { profiles?: unknown; activeProfileId?: unknown }
    if (Array.isArray(raw.profiles)) {
      const profiles = raw.profiles
        .map(normalizeProfile)
        .filter((entry): entry is EnvProfile => entry !== null)
      if (profiles.length > 0) {
        const activeProfileId =
          typeof raw.activeProfileId === 'string' &&
          profiles.some((profile) => profile.id === raw.activeProfileId)
            ? raw.activeProfileId
            : profiles[0].id
        return { profiles, activeProfileId }
      }
    }
  }
  const profile = createDefaultProfile(loadLegacyEnvVars())
  return { profiles: [profile], activeProfileId: profile.id }
}

/** Materializes imported profiles, preserving local secret values where possible. */
export function materializeImportedProfiles(
  imported: ImportedProfileShape[],
  existing: EnvProfile[],
  activeIndex = 0
): ProfilesState {
  const profiles = imported
    .filter((profile) => profile && typeof profile.name === 'string')
    .map((profile) => {
      const name = profile.name.trim().slice(0, 80) || 'Profile'
      const previous = existing.find((entry) => entry.name === name)
      const vars: EnvVar[] = profile.vars
        .filter((entry) => entry && typeof entry.key === 'string' && entry.key.trim())
        .map((entry) => {
          const key = entry.key.trim().slice(0, 200)
          if (entry.secret && entry.value === REDACTED) {
            const existingVar = previous?.vars.find((candidate) => candidate.key === key)
            if (existingVar) {
              return {
                id: newId(),
                key,
                value: existingVar.value,
                enabled: existingVar.enabled,
                secret: true
              }
            }
            return { id: newId(), key, value: '', enabled: false, secret: true }
          }
          return {
            id: newId(),
            key,
            value: typeof entry.value === 'string' ? entry.value.slice(0, 16_384) : '',
            enabled: entry.enabled !== false,
            secret: entry.secret === true
          }
        })
      return { id: newId(), name, baseUrl: profile.baseUrl ?? '', vars }
    })
  if (profiles.length === 0) {
    const fallback = createDefaultProfile([])
    return { profiles: [fallback], activeProfileId: fallback.id }
  }
  const safeIndex = Math.max(0, Math.min(profiles.length - 1, Math.round(activeIndex) || 0))
  return { profiles, activeProfileId: profiles[safeIndex].id }
}

export function useEnvVars() {
  const [state, setState] = useState<ProfilesState>(loadProfiles)
  const activeProfile =
    state.profiles.find((profile) => profile.id === state.activeProfileId) ?? state.profiles[0]
  const envVars = activeProfile.vars

  useEffect(() => {
    writeJson(PROFILES_KEY, state)
    writeJson(ENV_KEY, envVars)
  }, [state, envVars])

  const updateActiveProfile = useCallback(
    (updater: (profile: EnvProfile) => EnvProfile) => {
      setState((previous) => ({
        ...previous,
        profiles: previous.profiles.map((profile) =>
          profile.id === previous.activeProfileId ? updater(profile) : profile
        )
      }))
    },
    []
  )

  const add = useCallback(() => {
    updateActiveProfile((profile) => ({
      ...profile,
      vars: [...profile.vars, { id: newId(), key: '', value: '', enabled: true }]
    }))
  }, [updateActiveProfile])

  const update = useCallback(
    (id: string, patch: Partial<EnvVar>) => {
      updateActiveProfile((profile) => ({
        ...profile,
        vars: profile.vars.map((entry) =>
          entry.id === id ? { ...entry, ...patch } : entry
        )
      }))
    },
    [updateActiveProfile]
  )

  const remove = useCallback(
    (id: string) => {
      updateActiveProfile((profile) => ({
        ...profile,
        vars: profile.vars.filter((entry) => entry.id !== id)
      }))
    },
    [updateActiveProfile]
  )

  const addProfile = useCallback((name?: string) => {
    setState((previous) => {
      const names = new Set(previous.profiles.map((profile) => profile.name))
      let number = previous.profiles.length + 1
      while (names.has(`Profile ${number}`)) number += 1
      const profile: EnvProfile = {
        id: newId(),
        name: name?.trim().slice(0, 80) || `Profile ${number}`,
        baseUrl: '',
        vars: []
      }
      return { profiles: [...previous.profiles, profile], activeProfileId: profile.id }
    })
  }, [])

  const updateProfile = useCallback((id: string, patch: Partial<Pick<EnvProfile, 'name' | 'baseUrl'>>) => {
    setState((previous) => ({
      ...previous,
      profiles: previous.profiles.map((profile) =>
        profile.id === id
          ? {
              ...profile,
              ...patch,
              name: patch.name !== undefined ? patch.name.slice(0, 80) : profile.name,
              baseUrl:
                patch.baseUrl !== undefined ? patch.baseUrl.slice(0, 2048) : profile.baseUrl
            }
          : profile
      )
    }))
  }, [])

  const removeProfile = useCallback((id: string) => {
    setState((previous) => {
      if (previous.profiles.length <= 1) return previous
      const index = previous.profiles.findIndex((profile) => profile.id === id)
      if (index === -1) return previous
      const profiles = previous.profiles.filter((profile) => profile.id !== id)
      const activeProfileId =
        previous.activeProfileId === id
          ? profiles[Math.max(0, Math.min(index - 1, profiles.length - 1))].id
          : previous.activeProfileId
      return { profiles, activeProfileId }
    })
  }, [])

  const setActiveProfile = useCallback((id: string) => {
    setState((previous) =>
      previous.profiles.some((profile) => profile.id === id)
        ? { ...previous, activeProfileId: id }
        : previous
    )
  }, [])

  const importProfiles = useCallback(
    (imported: ImportedProfileShape[], activeIndex?: number) => {
      setState((previous) =>
        materializeImportedProfiles(imported, previous.profiles, activeIndex ?? 0)
      )
    },
    []
  )

  return useMemo(
    () => ({
      envVars,
      envProfiles: state.profiles,
      activeProfileId: activeProfile.id,
      activeProfile,
      add,
      update,
      remove,
      addProfile,
      updateProfile,
      removeProfile,
      setActiveProfile,
      importProfiles
    }),
    [
      activeProfile,
      add,
      addProfile,
      envVars,
      importProfiles,
      remove,
      removeProfile,
      setActiveProfile,
      state.profiles,
      update,
      updateProfile
    ]
  )
}
