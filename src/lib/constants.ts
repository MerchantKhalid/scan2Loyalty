export const POLICY_VERSION = "1.0";
export type TemplateDef = { subject: string; body: string; label: string };
export const DEFAULT_TEMPLATES: Record<string, TemplateDef> = {
  WELCOME: {
    label: "Welcome coupon",
    subject: "Your welcome gift from {{restaurant_name}}",
    body: "Welcome {{first_name}}! Thank you for joining us. Enjoy {{discount_text}} your next appetizer. Your exclusive code is {{coupon_code}}. Valid for {{validity_days}} days. We can't wait to see you again!\n{{coupon_url}}",
  },
  EXISTING: {
    label: "Existing customer (re-scan)",
    subject: "Welcome back to {{restaurant_name}}",
    body: "Welcome back {{first_name}}! You're already part of our family. See your rewards and points here: {{profile_link}}",
  },
  FEEDBACK: {
    label: "Post-visit feedback",
    subject: "How was your visit to {{restaurant_name}}?",
    body: "Hi {{first_name}}! Thank you for visiting us. How was your experience? We would love to hear your feedback: {{feedback_link}}",
  },
  REMINDER: {
    label: "Unused coupon reminder",
    subject: "Your appetizer reward is still waiting",
    body: "Hi {{first_name}}! We still have a special appetizer reward waiting for you. Don't miss your chance to enjoy it. Visit us soon! Code {{coupon_code}}: {{coupon_url}}",
  },
  BIRTHDAY_ADVANCE: {
    label: "Birthday – 7 days before",
    subject: "A birthday gift is waiting for you 🎂",
    body: "Hi {{first_name}}! Your birthday is almost here. We have a special gift waiting for you: a FREE dessert on your birthday! Code {{coupon_code}}: {{coupon_url}}",
  },
  BIRTHDAY_DAY: {
    label: "Birthday – on the day",
    subject: "Happy Birthday {{first_name}}! 🎉",
    body: "Happy Birthday {{first_name}}! Celebrate with us today and enjoy your FREE dessert! Code {{coupon_code}}: {{coupon_url}}",
  },
  REFERRAL_REWARD: {
    label: "Referral reward",
    subject: "Your referral reward is here",
    body: "Hi {{first_name}}! Thanks for spreading the word. Your referral reward ({{discount_text}}) is ready. Code {{coupon_code}}: {{coupon_url}}",
  },
};
