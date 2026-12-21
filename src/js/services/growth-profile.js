'use strict';
/** Explicit per-visit reference policy. Language/country/IP never select it. */
class GrowthProfile {
    static read(raw, { allowFenton = false } = {}) {
        const profile = raw?.growthProfile ?? 'who';
        if (allowFenton && ['fenton-growth', 'fenton-birthsize'].includes(profile)) return profile;
        if (!['who', 'us', 'intergrowth'].includes(profile)) throw Error('growthProfileInvalid');
        return profile;
    }
    static family(child, opts) {
        const p = this.read(child, opts);
        if (p === 'fenton-growth' || p === 'fenton-birthsize') return 'FENTON2025';
        if (p === 'intergrowth') return 'INTERGROWTH2015';
        if (p === 'us' && child.totalAgeMonths >= 24) return 'CDC2000';
        return child.totalAgeMonths < 60 ? 'WHO2006' : 'WHO2007';
    }
    static agePrecision(child){return ['months','totalMonths'].includes(child.ageMode)&&Number.isInteger(child.totalAgeMonths)?'completedMonths':'exact';}
    static calculationAge(child) {
        if(this.read(child)==='intergrowth')return child.totalAgeMonths;
        return child.totalAgeMonths + (this.family(child) === 'CDC2000' && this.agePrecision(child) === 'completedMonths' ? 0.5 : 0);
    }
    static context(child) {
        if(this.read(child)==='intergrowth')return {version:1,profile:'intergrowth',postmenstrualDays:child.postmenstrualDays};
        return this.read(child) === 'who' ? undefined : {version: 1, profile: 'us', reportedAgeInMonths: child.totalAgeMonths, agePrecision: this.agePrecision(child)};
    }
    static checkContext(result) {
        const ctx = result.profileContext;
        if(ctx?.profile==='intergrowth'){
            if(ctx.version!==1||Object.keys(ctx).sort().join(',')!=='postmenstrualDays,profile,version'||!Number.isInteger(ctx.postmenstrualDays)||ctx.postmenstrualDays<189||ctx.postmenstrualDays>448||result.referenceFamily!=='INTERGROWTH2015'||result.intergrowthContext?.age?.postmenstrualDays!==ctx.postmenstrualDays)throw Error('importInvalid');
            return 'intergrowth';
        }
        if(result.referenceFamily==='INTERGROWTH2015')throw Error('importInvalid');
        if (ctx === undefined) {if (result.referenceFamily === 'CDC2000') throw Error('importInvalid'); return 'who';}
        if (!ctx || ctx.version !== 1 || ctx.profile !== 'us' || !['exact', 'completedMonths'].includes(ctx.agePrecision) || !Number.isFinite(ctx.reportedAgeInMonths) || ctx.reportedAgeInMonths < 0 || ctx.reportedAgeInMonths >= 240 || ctx.agePrecision === 'completedMonths' && !Number.isInteger(ctx.reportedAgeInMonths)) throw Error('importInvalid');
        const cdc = ctx.reportedAgeInMonths >= 24, age = ctx.reportedAgeInMonths + (cdc && ctx.agePrecision === 'completedMonths' ? 0.5 : 0);
        if (age >= 240 || result.ageInMonths !== age || result.referenceFamily !== (cdc ? 'CDC2000' : 'WHO2006')) throw Error('importInvalid');
        return 'us';
    }
}
if (typeof module !== 'undefined' && module.exports) module.exports = {GrowthProfile}; else window.GrowthProfile = GrowthProfile;
