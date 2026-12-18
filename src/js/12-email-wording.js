// ============================================================================
// EMAIL WORDING — approved paragraphs only. One blank line between paragraphs.
// Fields come from emailFields. A link occupies its own line and uses a key
// from email_drafts.LINKS. No HTML or internal task comments in this library.
// ============================================================================
var EMAIL_WORDING = {
  acceptance: [
    "Your plan submittal for {address} has been accepted and is in line for review.",
    "Once your plan is reviewed, you will receive an email identifying whether the plans have been approved or what additional information is required for approval.  Permit Number {record} has been assigned to your application.",
    "In addition to the building plan review, the following items/reviews need to be completed before the permit can be issued:",
    "•  Zoning review – Zoning has been given the plans and will contact you directly if they are approved or additional info is needed.",
    "{paymentSection}",
    "Once all the items above have been approved and completed, your permit will be emailed to you and work can begin."
  ],
  payment: "•  Payment – Your permit is already available to pay in your online account:\n{payment}\n    Cost: {amount}",
  reminder: [
    "This is a reminder that the permit application for {summary} has been reviewed and approved but the permit has not yet been issued.",
    "Please arrange to have the contractor book an appointment at our permit counter to pay any outstanding fees and collect the approved plans so the permit can be issued.",
    "{booking}"
  ],
  historic: [
    "We have received your online application {record} at {address} for:",
    "{work}",
    "This property is in a local historic district or is a local landmark and may require a Certificate of Approval (COA) before the permit application can be approved and issued.  Your permit application cannot be processed or issued until the Preservation team has recorded their approval in the permit application.",
    "Please review the links below for information on how to prepare your application. Applications will require, at least, pictures of existing conditions, a narrative scope of work, and a list of proposed materials or product specifications. Email submittals to the Preservation Planning Team at {team}.",
    "{coa}",
    "Local Landmarks:\n{landmark}",
    "Local Historic Districts:\n{district}\n{design}",
    "You may contact the Preservation team at {team} or {phone} (email is preferred).",
    "Please be aware that the permit application will remain on hold until the Preservation team has granted approval.  Building Inspection staff cannot grant this approval.",
    "Thank you,"
  ]
};
