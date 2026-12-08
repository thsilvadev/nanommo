-- Production schema snapshot for local development.
-- Generated 2026-12-08T23:27:21Z by scripts/dev/fetch-prod-schema.sh
-- Schema only, no player data (plus the migrations table rows).

--
-- PostgreSQL database dump
--

\restrict dHYUfNZeThCMNGc9fccj2h75fQkienXeNLaciGocWIMgTuTEnp48HPxqYKTKoAT

-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


--
-- Name: battle_queue_entries_outcome_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.battle_queue_entries_outcome_enum AS ENUM (
    'win',
    'loss'
);


--
-- Name: characters_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.characters_status_enum AS ENUM (
    'town',
    'grinding',
    'dead_pending_return'
);


--
-- Name: equipped_items_slot_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.equipped_items_slot_enum AS ENUM (
    'head',
    'body',
    'mainHand',
    'offHand',
    'shoes',
    'cape',
    'accessoryLeft',
    'accessoryRight'
);


--
-- Name: inventory_items_location_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.inventory_items_location_enum AS ENUM (
    'inventory',
    'warehouse'
);


--
-- Name: market_orders_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.market_orders_status_enum AS ENUM (
    'active',
    'fulfilled',
    'cancelled',
    'expired'
);


--
-- Name: market_orders_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.market_orders_type_enum AS ENUM (
    'sell',
    'buy'
);


--
-- Name: weapon_proficiencies_weapontype_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.weapon_proficiencies_weapontype_enum AS ENUM (
    'sword',
    'greatsword',
    'dagger',
    'bow',
    'staff',
    'wand',
    'shield'
);


--
-- Name: check_party_deadline_at_commit(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_party_deadline_at_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      BEGIN
        DELETE FROM party_deadline_checks
        WHERE transaction_id = NEW.transaction_id AND due_at = NEW.due_at;

        IF clock_timestamp() + interval '50 milliseconds' >= NEW.due_at THEN
          RAISE EXCEPTION 'Encounter deadline reached before commit' USING ERRCODE = 'P7501';
        END IF;
        RETURN NULL;
      END;
      $$;


--
-- Name: record_character_map_arrival(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_character_map_arrival() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      BEGIN
        NEW."mapEnteredAt" := clock_timestamp();
        RETURN NEW;
      END;
      $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: active_battle_participants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.active_battle_participants (
    "characterId" uuid NOT NULL,
    "battleId" uuid NOT NULL
);


--
-- Name: battle_queue_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.battle_queue_entries (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "characterId" uuid NOT NULL,
    "sequenceIndex" integer NOT NULL,
    "mapId" character varying NOT NULL,
    "monsterId" character varying NOT NULL,
    "startAt" timestamp with time zone NOT NULL,
    "endAt" timestamp with time zone NOT NULL,
    outcome public.battle_queue_entries_outcome_enum NOT NULL,
    log jsonb NOT NULL,
    "xpGain" bigint NOT NULL,
    "goldGain" integer NOT NULL,
    drops jsonb DEFAULT '[]'::jsonb NOT NULL,
    "hpAfter" integer NOT NULL,
    "spAfter" integer NOT NULL,
    resolved boolean DEFAULT false NOT NULL,
    "seedUsed" character varying NOT NULL,
    "itemsConsumed" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "startingSnapshot" jsonb,
    "cancellationReason" character varying,
    "cancelledAt" timestamp with time zone,
    "tickDurationMs" integer DEFAULT 500 NOT NULL
);


--
-- Name: character_action_intents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.character_action_intents (
    id uuid NOT NULL,
    "characterId" uuid NOT NULL,
    "clientRequestId" character varying NOT NULL,
    sequence bigint NOT NULL,
    kind character varying NOT NULL,
    payload jsonb NOT NULL,
    status character varying NOT NULL,
    result jsonb,
    "createdAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    "completedAt" timestamp with time zone,
    CONSTRAINT character_action_intents_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'applied'::character varying, 'failed'::character varying, 'cancelled'::character varying])::text[])))
);


--
-- Name: characters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.characters (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "userId" uuid NOT NULL,
    name character varying(16) NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    xp bigint DEFAULT '0'::bigint NOT NULL,
    "unspentAttributePoints" integer DEFAULT 0 NOT NULL,
    str integer DEFAULT 5 NOT NULL,
    agi integer DEFAULT 5 NOT NULL,
    dex integer DEFAULT 5 NOT NULL,
    vit integer DEFAULT 5 NOT NULL,
    "int" integer DEFAULT 5 NOT NULL,
    luk integer DEFAULT 5 NOT NULL,
    gold numeric(15,0) DEFAULT '0'::numeric NOT NULL,
    "hpCurrent" integer NOT NULL,
    "spCurrent" integer NOT NULL,
    "currentMapId" character varying DEFAULT 'map_town'::character varying NOT NULL,
    status public.characters_status_enum DEFAULT 'town'::public.characters_status_enum NOT NULL,
    "activeGambitPageId" uuid,
    "lastDeathLog" jsonb,
    "activeFoodBuff" jsonb,
    "activeTempBuffs" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "statusEffects" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "lastSeenAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "pendingEquipmentChanges" jsonb,
    "regenAnchorAt" timestamp with time zone,
    "stateVersion" integer DEFAULT 1 NOT NULL,
    diet jsonb DEFAULT '[]'::jsonb NOT NULL,
    "dietLevels" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "autoFeed" boolean DEFAULT false NOT NULL,
    "pendingMapTransition" jsonb,
    "dominantHand" character varying(5) DEFAULT 'right'::character varying NOT NULL,
    "knownItemIds" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "discoveredMapIds" jsonb DEFAULT '["map_town"]'::jsonb NOT NULL,
    "savedTownMapId" character varying,
    "lastGrindStance" character varying(16) DEFAULT 'hunting'::character varying NOT NULL,
    "travelIntent" jsonb,
    "gatheringLevel" integer DEFAULT 1 NOT NULL,
    "gatheringCycle" jsonb DEFAULT '{"progress": 0, "cycleIndex": 0, "lastUpdatedAt": null, "varianceSeconds": null}'::jsonb NOT NULL,
    "encounterCycle" jsonb DEFAULT '{"nextAt": null, "cycleIndex": 0}'::jsonb NOT NULL,
    "fleeAttemptIndex" integer DEFAULT 0 NOT NULL,
    "fleeNextAttemptAt" timestamp with time zone,
    cooking_level integer DEFAULT 1 NOT NULL,
    cooking_xp bigint DEFAULT 0 NOT NULL,
    cooking_session jsonb,
    "gatheringXp" integer DEFAULT 0 NOT NULL,
    "resourceRegenAt" timestamp with time zone,
    "consumableCooldowns" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "questOfferProgress" jsonb DEFAULT '{}'::jsonb NOT NULL,
    alchemy_level integer DEFAULT 1 NOT NULL,
    alchemy_xp bigint DEFAULT 0 NOT NULL,
    blacksmith_level integer DEFAULT 1 NOT NULL,
    blacksmith_xp bigint DEFAULT 0 NOT NULL,
    crafting_session jsonb,
    soul_tokens integer DEFAULT 1000 NOT NULL,
    notification_state jsonb DEFAULT '{"pendingPush": null, "acknowledged": []}'::jsonb NOT NULL,
    sex character varying(6),
    height smallint,
    "heightCm" smallint,
    appearance jsonb,
    "autoPartyEnabled" boolean DEFAULT false NOT NULL,
    "autoPartyEnabledAt" timestamp with time zone,
    "mapEnteredAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: chat_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_reports (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "reporterUserId" uuid NOT NULL,
    "reportedUserId" uuid NOT NULL,
    "messageSnapshot" character varying(200) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL
);


--
-- Name: encounter_clocks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.encounter_clocks (
    "ownerKind" character varying NOT NULL,
    "ownerId" uuid NOT NULL,
    "mapId" character varying NOT NULL,
    cycle bigint DEFAULT 0 NOT NULL,
    "searchStartedAt" timestamp with time zone NOT NULL,
    "dueAt" timestamp with time zone NOT NULL,
    seed character varying NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    roster jsonb DEFAULT '[]'::jsonb NOT NULL,
    status character varying NOT NULL,
    CONSTRAINT "encounter_clocks_ownerKind_check" CHECK ((("ownerKind")::text = ANY ((ARRAY['character'::character varying, 'party'::character varying])::text[]))),
    CONSTRAINT encounter_clocks_status_check CHECK (((status)::text = ANY ((ARRAY['searching'::character varying, 'consumed'::character varying, 'cancelled'::character varying])::text[])))
);


--
-- Name: equipped_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipped_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "characterId" uuid NOT NULL,
    slot public.equipped_items_slot_enum NOT NULL,
    "itemId" character varying NOT NULL,
    "instanceData" jsonb
);


--
-- Name: gambit_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gambit_pages (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "characterId" uuid NOT NULL,
    "slotIndex" integer NOT NULL,
    title character varying(30),
    lines jsonb DEFAULT '[]'::jsonb NOT NULL
);


--
-- Name: global_chat_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.global_chat_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sender_character_id uuid,
    sender_name_snapshot character varying(16) NOT NULL,
    message character varying(200) NOT NULL,
    sent_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: inventory_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "characterId" uuid NOT NULL,
    location public.inventory_items_location_enum NOT NULL,
    "slotIndex" integer NOT NULL,
    "itemId" character varying NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    "instanceData" jsonb
);


--
-- Name: mail_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mail_messages (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "recipientCharacterId" uuid NOT NULL,
    "itemId" character varying,
    "itemInstanceData" jsonb,
    quantity integer,
    subject character varying NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    collected boolean DEFAULT false NOT NULL,
    "senderCharacterId" uuid,
    "senderName" character varying(16) DEFAULT 'Auction House'::character varying NOT NULL,
    "recipientName" character varying(16) DEFAULT ''::character varying NOT NULL,
    "attachedGold" bigint,
    body text DEFAULT ''::text NOT NULL,
    "isRead" boolean DEFAULT false NOT NULL,
    "attachmentsCollected" boolean DEFAULT false NOT NULL,
    "senderDeleted" boolean DEFAULT false NOT NULL,
    "recipientDeleted" boolean DEFAULT false NOT NULL,
    "sourceKey" character varying
);


--
-- Name: map_kill_counters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.map_kill_counters (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "characterId" uuid NOT NULL,
    "mapId" character varying NOT NULL,
    epoch integer DEFAULT 0 NOT NULL,
    "mapKillCount" integer DEFAULT 0 NOT NULL,
    "perMonsterKillCount" jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: market_deals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.market_deals (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "buyerCharacterId" uuid NOT NULL,
    "sellerCharacterId" uuid NOT NULL,
    "itemId" character varying NOT NULL,
    "itemInstanceData" jsonb,
    quantity integer NOT NULL,
    "pricePerUnit" integer NOT NULL,
    "feeCollected" bigint NOT NULL,
    "dealAt" timestamp with time zone NOT NULL
);


--
-- Name: market_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.market_orders (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "characterId" uuid NOT NULL,
    type public.market_orders_type_enum NOT NULL,
    "itemId" character varying NOT NULL,
    "itemInstanceData" jsonb,
    quantity integer NOT NULL,
    "pricePerUnit" integer NOT NULL,
    "escrowedItemQuantity" integer,
    "escrowedGold" bigint,
    status public.market_orders_status_enum NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "listingFeeGold" integer DEFAULT 0 NOT NULL
);


--
-- Name: migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.migrations (
    id integer NOT NULL,
    "timestamp" bigint NOT NULL,
    name character varying NOT NULL
);


--
-- Name: migrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.migrations_id_seq OWNED BY public.migrations.id;


--
-- Name: parties; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.parties (
    id uuid NOT NULL,
    kind character varying NOT NULL,
    "leaderCharacterId" uuid NOT NULL,
    "mapId" character varying NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    activity jsonb,
    "createdAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT parties_kind_check CHECK (((kind)::text = ANY ((ARRAY['manual'::character varying, 'auto'::character varying])::text[])))
);


--
-- Name: party_deadline_checks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.party_deadline_checks (
    transaction_id xid8 DEFAULT pg_current_xact_id() NOT NULL,
    due_at timestamp with time zone NOT NULL
);


--
-- Name: party_invites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.party_invites (
    id uuid NOT NULL,
    "inviterId" uuid NOT NULL,
    "candidateId" uuid NOT NULL,
    "partyId" uuid,
    mode character varying NOT NULL,
    status character varying NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    "clientRequestId" character varying NOT NULL,
    CONSTRAINT party_invites_check CHECK (("inviterId" <> "candidateId")),
    CONSTRAINT party_invites_mode_check CHECK (((mode)::text = ANY ((ARRAY['manual'::character varying, 'auto'::character varying])::text[]))),
    CONSTRAINT party_invites_status_check CHECK (((status)::text = ANY ((ARRAY['offered'::character varying, 'accepted'::character varying, 'cancelled'::character varying, 'expired'::character varying, 'joined'::character varying])::text[])))
);


--
-- Name: party_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.party_members (
    "partyId" uuid NOT NULL,
    "characterId" uuid NOT NULL,
    "orderIndex" smallint NOT NULL,
    "joinedAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    "pendingLeave" boolean DEFAULT false NOT NULL,
    reason character varying,
    CONSTRAINT "party_members_orderIndex_check" CHECK ((("orderIndex" >= 0) AND ("orderIndex" <= 4)))
);


--
-- Name: party_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.party_outbox (
    id uuid NOT NULL,
    "characterId" uuid NOT NULL,
    event character varying NOT NULL,
    payload jsonb NOT NULL,
    "createdAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    "publishedAt" timestamp with time zone
);


--
-- Name: push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "characterId" uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    locale character varying(8) DEFAULT 'en-US'::character varying NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: quest_instances; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quest_instances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "characterId" uuid NOT NULL,
    "questId" character varying NOT NULL,
    status character varying(16) DEFAULT 'active'::character varying NOT NULL,
    progress jsonb DEFAULT '{}'::jsonb NOT NULL,
    "acceptedAt" timestamp with time zone NOT NULL,
    "expiresAt" timestamp with time zone,
    "completedAt" timestamp with time zone,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: shared_battle_participants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shared_battle_participants (
    "battleId" uuid NOT NULL,
    "characterId" uuid NOT NULL,
    snapshot jsonb NOT NULL,
    result jsonb
);


--
-- Name: shared_battles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shared_battles (
    id uuid NOT NULL,
    "engineVersion" smallint DEFAULT 2 NOT NULL,
    "partyId" uuid,
    "mapId" character varying NOT NULL,
    seed character varying NOT NULL,
    "startAt" timestamp with time zone NOT NULL,
    "endAt" timestamp with time zone NOT NULL,
    state character varying NOT NULL,
    snapshot jsonb NOT NULL,
    log jsonb NOT NULL,
    result jsonb,
    revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT "shared_battles_engineVersion_check" CHECK (("engineVersion" = 2)),
    CONSTRAINT shared_battles_state_check CHECK (((state)::text = ANY ((ARRAY['scheduled'::character varying, 'started'::character varying, 'resolved'::character varying, 'fled'::character varying])::text[])))
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    email character varying NOT NULL,
    "passwordHash" character varying,
    "emailVerified" boolean DEFAULT false NOT NULL,
    "emailVerificationToken" character varying,
    "passwordResetToken" character varying,
    "passwordResetExpiresAt" timestamp with time zone,
    "activeSessionId" character varying,
    "isMuted" boolean DEFAULT false NOT NULL,
    "muteExpiresAt" timestamp with time zone,
    "lastSeenAt" timestamp with time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "emailVerificationTokenExpiresAt" timestamp with time zone,
    "lastResendVerificationAt" timestamp with time zone,
    provider character varying DEFAULT 'local'::character varying NOT NULL,
    "providerId" character varying,
    "lastLoginAt" timestamp with time zone,
    "failedLoginCount" integer DEFAULT 0 NOT NULL,
    "lockedUntil" timestamp with time zone,
    role character varying(16) DEFAULT 'player'::character varying NOT NULL,
    CONSTRAINT "CHK_users_role" CHECK (((role)::text = ANY ((ARRAY['player'::character varying, 'gm'::character varying])::text[])))
);


--
-- Name: weapon_proficiencies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weapon_proficiencies (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "characterId" uuid NOT NULL,
    "weaponType" character varying(16) NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    xp bigint DEFAULT '0'::bigint NOT NULL,
    "spentSkillPoints" integer DEFAULT 0 NOT NULL,
    "skillRanks" jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: migrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations ALTER COLUMN id SET DEFAULT nextval('public.migrations_id_seq'::regclass);


--
-- Name: mail_messages PK_1bd6e76ef3b3d4aff7d0510a509; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mail_messages
    ADD CONSTRAINT "PK_1bd6e76ef3b3d4aff7d0510a509" PRIMARY KEY (id);


--
-- Name: gambit_pages PK_1f127d368aadb862248a07d2fba; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gambit_pages
    ADD CONSTRAINT "PK_1f127d368aadb862248a07d2fba" PRIMARY KEY (id);


--
-- Name: weapon_proficiencies PK_2a0b3b10977f8b37774a484b5a5; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weapon_proficiencies
    ADD CONSTRAINT "PK_2a0b3b10977f8b37774a484b5a5" PRIMARY KEY (id);


--
-- Name: equipped_items PK_35dfd79015508552afbde305fae; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipped_items
    ADD CONSTRAINT "PK_35dfd79015508552afbde305fae" PRIMARY KEY (id);


--
-- Name: market_deals PK_393fe661860995e9c8558e16974; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_deals
    ADD CONSTRAINT "PK_393fe661860995e9c8558e16974" PRIMARY KEY (id);


--
-- Name: chat_reports PK_723a48cf6cb1df543d81717f4d2; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_reports
    ADD CONSTRAINT "PK_723a48cf6cb1df543d81717f4d2" PRIMARY KEY (id);


--
-- Name: migrations PK_8c82d7f526340ab734260ea46be; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations
    ADD CONSTRAINT "PK_8c82d7f526340ab734260ea46be" PRIMARY KEY (id);


--
-- Name: characters PK_9d731e05758f26b9315dac5e378; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.characters
    ADD CONSTRAINT "PK_9d731e05758f26b9315dac5e378" PRIMARY KEY (id);


--
-- Name: users PK_a3ffb1c0c8416b9fc6f907b7433; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY (id);


--
-- Name: inventory_items PK_cf2f451407242e132547ac19169; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_items
    ADD CONSTRAINT "PK_cf2f451407242e132547ac19169" PRIMARY KEY (id);


--
-- Name: map_kill_counters PK_dea2ac48fdf51057941c60b2e62; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_kill_counters
    ADD CONSTRAINT "PK_dea2ac48fdf51057941c60b2e62" PRIMARY KEY (id);


--
-- Name: market_orders PK_e1fe67e5c646e19e8c5257896ca; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_orders
    ADD CONSTRAINT "PK_e1fe67e5c646e19e8c5257896ca" PRIMARY KEY (id);


--
-- Name: battle_queue_entries PK_fec4284082c465511ae96213e41; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.battle_queue_entries
    ADD CONSTRAINT "PK_fec4284082c465511ae96213e41" PRIMARY KEY (id);


--
-- Name: quest_instances PK_quest_instances_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quest_instances
    ADD CONSTRAINT "PK_quest_instances_id" PRIMARY KEY (id);


--
-- Name: characters UQ_7c1bf02092d401b55ecc243ef1f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.characters
    ADD CONSTRAINT "UQ_7c1bf02092d401b55ecc243ef1f" UNIQUE ("userId");


--
-- Name: characters UQ_86a2bcc85e3473ecf3693dfe5a1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.characters
    ADD CONSTRAINT "UQ_86a2bcc85e3473ecf3693dfe5a1" UNIQUE (name);


--
-- Name: users UQ_a49a58e5fe52d7f5458a0863ae1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "UQ_a49a58e5fe52d7f5458a0863ae1" UNIQUE (provider, email);


--
-- Name: equipped_items UQ_b3cfd56f065fa6cff29321374af; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipped_items
    ADD CONSTRAINT "UQ_b3cfd56f065fa6cff29321374af" UNIQUE ("characterId", slot);


--
-- Name: map_kill_counters UQ_e5faa9eaad307810ffe15dbc60d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_kill_counters
    ADD CONSTRAINT "UQ_e5faa9eaad307810ffe15dbc60d" UNIQUE ("characterId", "mapId");


--
-- Name: inventory_items UQ_ef1b3b8dbee3fb70d0a5238e636; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_items
    ADD CONSTRAINT "UQ_ef1b3b8dbee3fb70d0a5238e636" UNIQUE ("characterId", location, "slotIndex");


--
-- Name: weapon_proficiencies UQ_f77179f386da2df6e39d8f590ff; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weapon_proficiencies
    ADD CONSTRAINT "UQ_f77179f386da2df6e39d8f590ff" UNIQUE ("characterId", "weaponType");


--
-- Name: users UQ_users_provider_email; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "UQ_users_provider_email" UNIQUE (provider, email);


--
-- Name: active_battle_participants active_battle_participants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.active_battle_participants
    ADD CONSTRAINT active_battle_participants_pkey PRIMARY KEY ("characterId");


--
-- Name: character_action_intents character_action_intents_characterId_clientRequestId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_action_intents
    ADD CONSTRAINT "character_action_intents_characterId_clientRequestId_key" UNIQUE ("characterId", "clientRequestId");


--
-- Name: character_action_intents character_action_intents_characterId_sequence_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_action_intents
    ADD CONSTRAINT "character_action_intents_characterId_sequence_key" UNIQUE ("characterId", sequence);


--
-- Name: character_action_intents character_action_intents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_action_intents
    ADD CONSTRAINT character_action_intents_pkey PRIMARY KEY (id);


--
-- Name: encounter_clocks encounter_clocks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.encounter_clocks
    ADD CONSTRAINT encounter_clocks_pkey PRIMARY KEY ("ownerKind", "ownerId");


--
-- Name: global_chat_messages global_chat_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.global_chat_messages
    ADD CONSTRAINT global_chat_messages_pkey PRIMARY KEY (id);


--
-- Name: parties parties_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parties
    ADD CONSTRAINT parties_pkey PRIMARY KEY (id);


--
-- Name: party_deadline_checks party_deadline_checks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_deadline_checks
    ADD CONSTRAINT party_deadline_checks_pkey PRIMARY KEY (transaction_id, due_at);


--
-- Name: party_invites party_invites_inviterId_clientRequestId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_invites
    ADD CONSTRAINT "party_invites_inviterId_clientRequestId_key" UNIQUE ("inviterId", "clientRequestId");


--
-- Name: party_invites party_invites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_invites
    ADD CONSTRAINT party_invites_pkey PRIMARY KEY (id);


--
-- Name: party_members party_members_characterId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_members
    ADD CONSTRAINT "party_members_characterId_key" UNIQUE ("characterId");


--
-- Name: party_members party_members_partyId_orderIndex_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_members
    ADD CONSTRAINT "party_members_partyId_orderIndex_key" UNIQUE ("partyId", "orderIndex") DEFERRABLE INITIALLY DEFERRED;


--
-- Name: party_members party_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_members
    ADD CONSTRAINT party_members_pkey PRIMARY KEY ("partyId", "characterId");


--
-- Name: party_outbox party_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_outbox
    ADD CONSTRAINT party_outbox_pkey PRIMARY KEY (id);


--
-- Name: push_subscriptions push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: shared_battle_participants shared_battle_participants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_battle_participants
    ADD CONSTRAINT shared_battle_participants_pkey PRIMARY KEY ("battleId", "characterId");


--
-- Name: shared_battles shared_battles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_battles
    ADD CONSTRAINT shared_battles_pkey PRIMARY KEY (id);


--
-- Name: IDX_07d1a8662d6e7cf48c9ff4a148; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_07d1a8662d6e7cf48c9ff4a148" ON public.market_orders USING btree ("itemId");


--
-- Name: IDX_24f57c3dd62df221889b7157f8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_24f57c3dd62df221889b7157f8" ON public.market_deals USING btree ("buyerCharacterId");


--
-- Name: IDX_34fee76cebaab70193761e5999; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_34fee76cebaab70193761e5999" ON public.gambit_pages USING btree ("characterId");


--
-- Name: IDX_3629eda9f05aa8a0256cd2cf8a; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_3629eda9f05aa8a0256cd2cf8a" ON public.market_deals USING btree ("sellerCharacterId");


--
-- Name: IDX_4e44ade82702ee4b963801a0e6; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_4e44ade82702ee4b963801a0e6" ON public.inventory_items USING btree ("characterId");


--
-- Name: IDX_5c05f3b4ae9136e694a2de90f3; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_5c05f3b4ae9136e694a2de90f3" ON public.market_orders USING btree ("characterId");


--
-- Name: IDX_7c1bf02092d401b55ecc243ef1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_7c1bf02092d401b55ecc243ef1" ON public.characters USING btree ("userId");


--
-- Name: IDX_a6ac5fe71f8be9fa98b67573ba; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a6ac5fe71f8be9fa98b67573ba" ON public.chat_reports USING btree ("reportedUserId");


--
-- Name: IDX_c5b5efbba65ecb20bb98336f52; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_c5b5efbba65ecb20bb98336f52" ON public.mail_messages USING btree ("recipientCharacterId");


--
-- Name: IDX_c99c791c9f68c4844879e8b19d; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_c99c791c9f68c4844879e8b19d" ON public.battle_queue_entries USING btree ("characterId", "sequenceIndex");


--
-- Name: IDX_characters_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_characters_name" ON public.characters USING btree (name);


--
-- Name: IDX_d21f069ea54c0aef87f68c4d56; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_d21f069ea54c0aef87f68c4d56" ON public.chat_reports USING btree ("reporterUserId");


--
-- Name: IDX_dfdc8df5bf063428feb20e31e7; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_dfdc8df5bf063428feb20e31e7" ON public.weapon_proficiencies USING btree ("characterId");


--
-- Name: IDX_f9c58da3f7846bbda339b9e12e; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_f9c58da3f7846bbda339b9e12e" ON public.map_kill_counters USING btree ("characterId");


--
-- Name: IDX_fceb760952fb6c7c5eff525089; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_fceb760952fb6c7c5eff525089" ON public.equipped_items USING btree ("characterId");


--
-- Name: IDX_global_chat_messages_sent_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_global_chat_messages_sent_at" ON public.global_chat_messages USING btree (sent_at DESC, id DESC);


--
-- Name: IDX_mail_messages_senderCharacterId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_mail_messages_senderCharacterId" ON public.mail_messages USING btree ("senderCharacterId");


--
-- Name: IDX_mail_messages_sourceKey_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_mail_messages_sourceKey_unique" ON public.mail_messages USING btree ("sourceKey");


--
-- Name: IDX_push_subscriptions_characterId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_push_subscriptions_characterId" ON public.push_subscriptions USING btree ("characterId");


--
-- Name: IDX_push_subscriptions_endpoint_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_push_subscriptions_endpoint_unique" ON public.push_subscriptions USING btree (endpoint);


--
-- Name: IDX_quest_instances_character_quest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_quest_instances_character_quest" ON public.quest_instances USING btree ("characterId", "questId");


--
-- Name: IDX_quest_instances_character_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_quest_instances_character_status" ON public.quest_instances USING btree ("characterId", status);


--
-- Name: parties_map_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX parties_map_kind ON public.parties USING btree ("mapId", kind);


--
-- Name: party_invites_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX party_invites_pending ON public.party_invites USING btree ("candidateId", status);


--
-- Name: party_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX party_outbox_pending ON public.party_outbox USING btree ("createdAt") WHERE ("publishedAt" IS NULL);


--
-- Name: characters character_map_arrival; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER character_map_arrival BEFORE UPDATE OF "currentMapId" ON public.characters FOR EACH ROW WHEN (((old."currentMapId")::text IS DISTINCT FROM (new."currentMapId")::text)) EXECUTE FUNCTION public.record_character_map_arrival();


--
-- Name: party_deadline_checks party_deadline_at_commit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER party_deadline_at_commit AFTER INSERT ON public.party_deadline_checks DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_party_deadline_at_commit();


--
-- Name: market_deals FK_24f57c3dd62df221889b7157f8f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_deals
    ADD CONSTRAINT "FK_24f57c3dd62df221889b7157f8f" FOREIGN KEY ("buyerCharacterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: gambit_pages FK_34fee76cebaab70193761e59990; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gambit_pages
    ADD CONSTRAINT "FK_34fee76cebaab70193761e59990" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: market_deals FK_3629eda9f05aa8a0256cd2cf8a8; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_deals
    ADD CONSTRAINT "FK_3629eda9f05aa8a0256cd2cf8a8" FOREIGN KEY ("sellerCharacterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: battle_queue_entries FK_41c93db60c8b54fedb0b56b8179; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.battle_queue_entries
    ADD CONSTRAINT "FK_41c93db60c8b54fedb0b56b8179" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: inventory_items FK_4e44ade82702ee4b963801a0e66; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_items
    ADD CONSTRAINT "FK_4e44ade82702ee4b963801a0e66" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: market_orders FK_5c05f3b4ae9136e694a2de90f33; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_orders
    ADD CONSTRAINT "FK_5c05f3b4ae9136e694a2de90f33" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: characters FK_7c1bf02092d401b55ecc243ef1f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.characters
    ADD CONSTRAINT "FK_7c1bf02092d401b55ecc243ef1f" FOREIGN KEY ("userId") REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: chat_reports FK_a6ac5fe71f8be9fa98b67573ba0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_reports
    ADD CONSTRAINT "FK_a6ac5fe71f8be9fa98b67573ba0" FOREIGN KEY ("reportedUserId") REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: mail_messages FK_c5b5efbba65ecb20bb98336f527; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mail_messages
    ADD CONSTRAINT "FK_c5b5efbba65ecb20bb98336f527" FOREIGN KEY ("recipientCharacterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: chat_reports FK_d21f069ea54c0aef87f68c4d563; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_reports
    ADD CONSTRAINT "FK_d21f069ea54c0aef87f68c4d563" FOREIGN KEY ("reporterUserId") REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: weapon_proficiencies FK_dfdc8df5bf063428feb20e31e77; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weapon_proficiencies
    ADD CONSTRAINT "FK_dfdc8df5bf063428feb20e31e77" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: map_kill_counters FK_f9c58da3f7846bbda339b9e12ec; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.map_kill_counters
    ADD CONSTRAINT "FK_f9c58da3f7846bbda339b9e12ec" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: equipped_items FK_fceb760952fb6c7c5eff525089b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipped_items
    ADD CONSTRAINT "FK_fceb760952fb6c7c5eff525089b" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: global_chat_messages FK_global_chat_messages_sender; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.global_chat_messages
    ADD CONSTRAINT "FK_global_chat_messages_sender" FOREIGN KEY (sender_character_id) REFERENCES public.characters(id) ON DELETE SET NULL;


--
-- Name: mail_messages FK_mail_messages_senderCharacterId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mail_messages
    ADD CONSTRAINT "FK_mail_messages_senderCharacterId" FOREIGN KEY ("senderCharacterId") REFERENCES public.characters(id) ON DELETE SET NULL;


--
-- Name: quest_instances FK_quest_instances_characterId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quest_instances
    ADD CONSTRAINT "FK_quest_instances_characterId" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: active_battle_participants active_battle_participants_battleId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.active_battle_participants
    ADD CONSTRAINT "active_battle_participants_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES public.shared_battles(id) ON DELETE CASCADE;


--
-- Name: active_battle_participants active_battle_participants_characterId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.active_battle_participants
    ADD CONSTRAINT "active_battle_participants_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: character_action_intents character_action_intents_characterId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.character_action_intents
    ADD CONSTRAINT "character_action_intents_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: parties parties_leaderCharacterId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parties
    ADD CONSTRAINT "parties_leaderCharacterId_fkey" FOREIGN KEY ("leaderCharacterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: party_invites party_invites_candidateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_invites
    ADD CONSTRAINT "party_invites_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: party_invites party_invites_inviterId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_invites
    ADD CONSTRAINT "party_invites_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: party_invites party_invites_partyId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_invites
    ADD CONSTRAINT "party_invites_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES public.parties(id) ON DELETE SET NULL;


--
-- Name: party_members party_members_characterId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_members
    ADD CONSTRAINT "party_members_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: party_members party_members_partyId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_members
    ADD CONSTRAINT "party_members_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES public.parties(id) ON DELETE CASCADE;


--
-- Name: party_outbox party_outbox_characterId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_outbox
    ADD CONSTRAINT "party_outbox_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: push_subscriptions push_subscriptions_characterId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT "push_subscriptions_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: shared_battle_participants shared_battle_participants_battleId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_battle_participants
    ADD CONSTRAINT "shared_battle_participants_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES public.shared_battles(id) ON DELETE CASCADE;


--
-- Name: shared_battle_participants shared_battle_participants_characterId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_battle_participants
    ADD CONSTRAINT "shared_battle_participants_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES public.characters(id) ON DELETE CASCADE;


--
-- Name: shared_battles shared_battles_partyId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_battles
    ADD CONSTRAINT "shared_battles_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES public.parties(id) ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--

\unrestrict dHYUfNZeThCMNGc9fccj2h75fQkienXeNLaciGocWIMgTuTEnp48HPxqYKTKoAT

--
-- PostgreSQL database dump
--

\restrict bnX4saAoTCRADwGIzh0u4hGjOYPVVLAutD7pbortcXBTDt5rjFYuWavt4V8TZf8

-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: migrations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.migrations (id, "timestamp", name) FROM stdin;
37	1770000000000	AccountDeletionCascades1770000000000
38	1770100000000	GrindPendingEquipment1770100000000
39	1770200000000	ContinuousRegenAnchor1770200000000
40	1770300000000	ReturnToTownAfterBattle1770300000000
41	1790877000000	CharacterStateVersion1790877000000
42	1790907000000	DietAutoFeed1790907000000
43	1792000000000	SplitRegistrationCharacterCreation1792000000000
44	1793000000000	GoogleOAuth1793000000000
45	1794000000000	TownAsMapAndGenericTransition1794000000000
46	1795000000000	HandEquipmentMasterySkills1795000000000
47	1796000000000	ResetExistingMasterySkillRanks1796000000000
48	1797000000000	DietUniqueFoodStreakRotation1797000000000
49	1798000000000	MonsterCatalogMapOverhaul1798000000000
50	1799000000000	ResetAllCharactersToCurrentTown1799000000000
51	1799100000000	ReconcileMasteryLevelsForCumulativeXp1799100000000
52	1799200000000	DefinitiveWorldMapViewport1799200000000
53	1799300000000	SmoothMasteryXpThresholds1799300000000
54	1799400000000	FormulaMasteryXpThresholds1799400000000
55	1799500000000	SavedTownWaypoint1799500000000
56	1799600000000	WorldTravelGatheringFlee1799600000000
57	1799700000000	GlobalChatIdleJournal1799700000000
58	1799800000000	CookingProgression1799800000000
59	1799900000000	GatheringProgression1799900000000
60	1799910000000	OffBattleResourcesAndConsumableCooldowns1799910000000
61	1799920000000	PlayerMarketAndMailbox1799920000000
62	1799930000000	QuestStandardization1799930000000
63	1800000000000	ProfessionCraftingRefinement1800000000000
64	1800100000000	SoulTokensAndOracleRespec1800100000000
65	1800200000000	GameNotifications1800200000000
66	1800300000000	BattleTickDuration1800300000000
67	1800400000000	CharacterAppearance1800400000000
68	1800500000000	PartyGroupCombat1800500000000
69	1800600000000	PartyDeadlineGuard1800600000000
70	1800700000000	CharacterMapArrival1800700000000
71	1800800000000	UserRole1800800000000
\.


--
-- Name: migrations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.migrations_id_seq', 71, true);


--
-- PostgreSQL database dump complete
--

\unrestrict bnX4saAoTCRADwGIzh0u4hGjOYPVVLAutD7pbortcXBTDt5rjFYuWavt4V8TZf8

