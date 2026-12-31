import { Logger } from '../helpers/logger.mjs';
import { CategoryLoggingConfig } from '../ui/category-logging-config.mjs';
import { TAHSkillSelector, DEFAULT_TAH_SKILLS } from '../token-action-hud/skill-selector.mjs';
import { ContentMigrationApp } from '../ui/content-migration-app.mjs';
import { LAST_REVIEWED_SETTING } from '../migrations/content-runner.mjs';
import { CUSTOM_AMMO_FAMILIES_SETTING } from '../helpers/combat/ammo-compatibility.mjs';
import { AmmoFamilyConfig } from '../ui/ammo-family-config.mjs';
import { NECRON_REANIMATION_SETTING } from '../helpers/combat/necron-reanimation.mjs';
import { GAUSS_FURY_FOR_HORDES_SETTING } from '../helpers/constants/combat-constants.mjs';

/**
 * Registers all world and client settings for the Deathwatch system.
 */
export class SettingsRegistrar {
  /**
   * Register all system settings
   */
  static register() {
    game.settings.register('deathwatch', CUSTOM_AMMO_FAMILIES_SETTING, {
      scope: 'world', config: false, type: Object, default: {}
    });
    game.settings.registerMenu('deathwatch', 'ammoFamilies', {
      name: 'Ammo Families',
      label: 'Manage Ammo Families',
      icon: 'fas fa-list',
      type: AmmoFamilyConfig,
      restricted: true
    });
    game.settings.register('deathwatch', LAST_REVIEWED_SETTING, {
      scope: 'world', config: false, type: String, default: ''
    });
    game.settings.registerMenu('deathwatch', 'compendiumItemUpdates', {
      name: 'Compendium Item Updates',
      label: 'Open Review',
      icon: 'fas fa-list-check',
      type: ContentMigrationApp,
      restricted: true
    });

    // Register Cohesion world settings
    game.settings.register('deathwatch', 'cohesion', {
      name: 'Kill-team Cohesion',
      scope: 'world',
      config: false,
      type: Object,
      default: { value: 0, max: 0 }
    });

    game.settings.register('deathwatch', 'squadLeader', {
      name: 'Squad Leader Actor ID',
      scope: 'world',
      config: false,
      type: String,
      default: ''
    });

    game.settings.register('deathwatch', 'armorRoster', {
      name: 'Kill-team members',
      scope: 'world',
      config: false,
      type: Array,
      default: []
    });

    game.settings.register('deathwatch', 'cohesionModifier', {
      name: 'Cohesion GM Modifier',
      scope: 'world',
      config: false,
      type: Number,
      default: 0
    });

    game.settings.register('deathwatch', 'cohesionDamageThisRound', {
      name: 'Cohesion Damage This Round',
      scope: 'world',
      config: false,
      type: Boolean,
      default: false
    });

    game.settings.register('deathwatch', 'activeSquadAbilities', {
      name: 'Active Squad Mode Abilities',
      scope: 'world',
      config: false,
      type: Array,
      default: []
    });

    // Log level setting
    game.settings.register('deathwatch', 'logLevel', {
      name: 'Log Level',
      hint: 'Control console verbosity: CONSOLE (always to browser console), DEBUG (verbose), INFO (normal), WARN (warnings only), ERROR (errors only)',
      scope: 'client',
      config: true,
      type: String,
      choices: {
        'CONSOLE': 'Console (Always output)',
        'DEBUG': 'Debug (Verbose)',
        'INFO': 'Info (Normal)',
        'WARN': 'Warnings Only',
        'ERROR': 'Errors Only'
      },
      default: 'INFO',
      onChange: () => {
        // Reinitialize logger with new level
        Logger.init();
      }
    });

    // Category logging setting (hidden, controlled by custom UI)
    game.settings.register('deathwatch', 'enabledLogCategories', {
      scope: 'client',
      config: false,
      type: Array,
      default: [],
      onChange: () => {
        // Reinitialize logger with new categories
        Logger.init();
      }
    });

    // Category logging configuration menu
    game.settings.registerMenu('deathwatch', 'categoryLoggingMenu', {
      name: 'Configure Category Logging',
      label: 'Category Logging',
      hint: 'Enable detailed logging for specific subsystems (Combat, Character, Psychic, Squad, Items, System)',
      icon: 'fas fa-list-check',
      type: CategoryLoggingConfig,
      restricted: false
    });

    game.settings.register('deathwatch', GAUSS_FURY_FOR_HORDES_SETTING, {
      name: 'Gauss Righteous Fury for Hordes',
      hint: 'Allow Horde attackers to trigger Righteous Fury with the Gauss weapon quality.',
      scope: 'world',
      config: true,
      type: Boolean,
      default: true
    });

    game.settings.register('deathwatch', NECRON_REANIMATION_SETTING, {
      name: 'Automate Necron Reanimation',
      hint: 'Roll Reanimation Protocols and Regeneration for eligible Necrons in combat. Disable to resolve recovery manually.',
      scope: 'world',
      config: true,
      type: Boolean,
      default: true
    });

    // Apply Damage button permission setting
    game.settings.register('deathwatch', 'restrictApplyDamageButton', {
      name: 'Restrict Apply Damage Button',
      hint: 'When enabled, players can only see Apply Damage buttons for their own actors. GM always sees all buttons. Disable if button visibility causes issues.',
      scope: 'world',
      config: true,
      type: Boolean,
      default: true
    });

    // Token Action HUD settings
    game.settings.register('deathwatch', 'enableTokenActionHUD', {
      name: 'Enable Token Action HUD',
      hint: 'Enable Token Action HUD integration. Requires Token Action HUD Core module to be active. Changes require reload.',
      scope: 'world',
      config: true,
      type: Boolean,
      default: false,
      requiresReload: true
    });

    // Skill selection list (per-client setting)
    game.settings.register('deathwatch', 'tahSkillList', {
      scope: 'client',
      config: false,
      type: Array,
      default: DEFAULT_TAH_SKILLS
    });

    // Skill selection menu
    game.settings.registerMenu('deathwatch', 'tahSkillSelector', {
      name: 'Select TAH Skills',
      label: 'Skill Selection',
      hint: 'Choose which skills appear in your Token Action HUD (to avoid clutter)',
      icon: 'fas fa-brain',
      type: TAHSkillSelector,
      restricted: false
    });
  }
}
