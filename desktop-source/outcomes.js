export function outcomes(db, threshold = 65) {
  const byPhone = new Map(
    db
      .prepare(
        `select phone,
 sum(role='Customer') replies,sum(role='AI') answers,max(case when role='Customer' then at end) received,
 max(case when role in ('Opening','AI','Follow-up') then at end) sent,
 max(case when role='Opening' then 1 else 0 end) opened from web_log group by phone`,
      )
      .all()
      .map((r) => [r.phone, r]),
  );
  const status = new Map(
    db
      .prepare("select * from whatsapp_status")
      .all()
      .map((r) => [r.phone, r]),
  );
  return (l, sig) => {
    const r = byPhone.get(l.phone) || {},
      state = status.get(l.phone);
    const responded = !!r.replies,
      unavailable = state?.status === "Not on WhatsApp" && !responded,
      interested =
        responded &&
        !["Blocked", "Lost"].includes(l.stage) &&
        sig?.reason !== "Declined" &&
        (["Qualified", "Booked", "Demo Requested", "Converted"].includes(
          l.stage,
        ) ||
          (sig?.score || 0) >= threshold),
      noPhone = !/^[1-9]\d{6,14}$/.test(l.phone || "");
    return {
      noPhone,
      unavailable,
      responded,
      interested,
      openingVisible: !!r.opened,
      aiAnswers: r.answers || 0,
      recentOutbound:
        (r.sent > Date.now() - 86400000 &&
          (!responded || r.received < r.sent)) ||
        (state?.status === "Attempt needs review" &&
          state.at > Date.now() - 86400000 &&
          !responded),
      waOutcome: noPhone
        ? "Missing or invalid phone"
        : unavailable
          ? "Not on WhatsApp"
          : responded
            ? interested
              ? "Interested"
              : "Responded"
            : r.opened
              ? "Awaiting response"
              : state?.status || "Unverified",
      lastIncoming: r.received ? new Date(r.received).toISOString() : "",
      interestReason: interested ? sig?.reason || l.stage : "",
    };
  };
}
