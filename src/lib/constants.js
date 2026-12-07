export const APP_VERSION = '7.1';

export const DEFAULT_PRODUCTS = [
  {id:"401-25",name:"401",packaging:"2.5 Gal",price:77},{id:"meltdown-25",name:"Meltdown",packaging:"2.5 Gal",price:58},{id:"meltdown-tote",name:"Meltdown",packaging:"Tote",price:55.5},
  {id:"biocast-max-25",name:"BioCast Max",packaging:"2.5 Gal",price:94.5},{id:"biocast-max-tote",name:"BioCast Max",packaging:"Tote",price:92},
  {id:"fullsun-25",name:"Full Sun",packaging:"2.5 Gal",price:35.5},{id:"fullsun-tote",name:"Full Sun",packaging:"Tote",price:33.5},
  {id:"relaxrx-25",name:"Relax Rx",packaging:"2.5 Gal",price:44},{id:"relaxrx-tote",name:"Relax Rx",packaging:"Tote",price:41.5},
  {id:"amino-25",name:"Amino",packaging:"2.5 Gal",price:45.5},{id:"amino-tote",name:"Amino",packaging:"Tote",price:43},
  {id:"hf12-25",name:"HF12",packaging:"2.5 Gal",price:19},{id:"hf12-tote",name:"HF12",packaging:"Tote",price:17},
  {id:"zinc9",name:"Zinc 9%",packaging:"",price:17.5},{id:"zinc9-tote",name:"Zinc 9%",packaging:"Tote",price:15.5},{id:"zinc9-25",name:"Zinc 9%",packaging:"2.5 Gal",price:17.5},
  {id:"boron7-tote",name:"Boron 7%",packaging:"Tote",price:11.5},{id:"boron7-25",name:"Boron 7%",packaging:"2.5 Gal",price:13.5},
  {id:"bioboost-corn",name:"BioBoost Corn",packaging:"",price:1047},{id:"bioboost-soy",name:"BioBoost Soybeans",packaging:"",price:541.5},
  {id:"humical",name:"HumiCal",packaging:"",price:11.5},{id:"blg",name:"BLG",packaging:"",price:44},
  {id:"defend-corn",name:"Defend 601 Corn",packaging:"",price:1681.88},{id:"defend-sb",name:"Defend 601 SB",packaging:"",price:598},
  {id:"prime-25",name:"Prime",packaging:"2.5 Gal",price:15.5},{id:"prime-tote",name:"Prime",packaging:"Tote",price:13.5},
  {id:"kace-25",name:"K ACE",packaging:"2.5 Gal",price:11.25},{id:"kace-tote",name:"K ACE",packaging:"Tote",price:7.75},
  {id:"biocast-25",name:"BioCast",packaging:"2.5 Gal",price:52},{id:"biocast-tote",name:"BioCast",packaging:"Tote",price:52},
  {id:"restock-25",name:"RepleNish",packaging:"2.5 Gal",price:76},{id:"sweet",name:"Sweet",packaging:"",price:17.7},
  {id:"nforce",name:"NForce",packaging:"",price:22.5},{id:"ntrust",name:"Ntrust",packaging:"",price:26},
  {id:"cornworx",name:"CornWorX",packaging:"",price:36},{id:"soyworx",name:"SoyWorX",packaging:"",price:9},
  {id:"advance",name:"Advance",packaging:"",price:24},{id:"caboom",name:"CaBoom",packaging:"",price:36},
  {id:"seaamino",name:"SeaAmino",packaging:"",price:32},{id:"respite",name:"Respite",packaging:"",price:58},
  {id:"fixate",name:"Fixate",packaging:"",price:58},{id:"synergy",name:"Synergy",packaging:"",price:10.5},
  {id:"melted-manure",name:"Melted Manure",packaging:"",price:4.5},{id:"piksi",name:"PiKSi Dust",packaging:"",price:600}
];

export const PACKAGING_OPTIONS = ['', '2.5 Gal', 'Tote', 'Bulk', '15 Gal'];
export const PACKAGING_SUFFIX = { '': '', '2.5 Gal': '-25', 'Tote': '-tote', 'Bulk': '-bulk', '15 Gal': '-15' };

export const STATUS_OPTIONS = [
  {value:"pending",label:"Pending",cls:"status-pending"},
  {value:"waiting",label:"Waiting on Check",cls:"status-waiting"},
  {value:"partial-sort",label:"Partially Sorted",cls:"status-partial-sort"},
  {value:"sorted",label:"Sorted & Ready",cls:"status-sorted"},
  {value:"shuttle",label:"Shuttle Filled",cls:"status-shuttle"},
  {value:"partial-deliver",label:"Partial Delivery",cls:"status-partial-deliver"},
  {value:"paid",label:"Paid & Delivered",cls:"status-paid"}
];
export const getStatus = v => STATUS_OPTIONS.find(s => s.value === v) || STATUS_OPTIONS[0];

export const RETURN_REASONS = [
  {value:"weigh-back",label:"Weigh Back (over-delivered)"},
  {value:"unused",label:"Unused / Not Needed"},
  {value:"damaged",label:"Damaged"},
  {value:"wrong-product",label:"Wrong Product"},
  {value:"other",label:"Other"}
];
export const returnReasonLabel = v => RETURN_REASONS.find(r => r.value === v)?.label || v || '—';

// Stock movements that are not supplier receipts. A negative qty is allowed for these.
export const ADJUSTMENT_REASONS = [
  {value:"count",label:"Physical count correction"},
  {value:"duplicate",label:"Duplicate entry reversal"},
  {value:"damaged",label:"Damaged / disposed"},
  {value:"transfer",label:"Transfer"},
  {value:"other",label:"Other"}
];

export const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
